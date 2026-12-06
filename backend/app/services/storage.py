"""PostgreSQL persistence. Credentials stay in backend/.env, outside Git."""
import os
from datetime import date, timedelta
from pathlib import Path
from dotenv import load_dotenv
import psycopg
from backend.app.services.risk_bands import POLICY, risk_details
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

class StorageNotConfigured(RuntimeError):
    pass

class StorageUnavailable(RuntimeError):
    pass

def is_configured():
    return bool(os.getenv("DATABASE_URL"))

def connection():
    if not is_configured():
        raise StorageNotConfigured("Set DATABASE_URL in backend/.env to connect PostgreSQL.")
    try:
        return psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row, connect_timeout=5, options="-c timezone=Africa/Cairo")
    except psycopg.OperationalError as error:
        raise StorageUnavailable("PostgreSQL is unreachable. Check the server and local connection settings.") from error

def initialize():
    # Deliberate setup command, not an automatic import of the Kaggle population.
    sql = (Path(__file__).resolve().parents[2] / "schema.sql").read_text()
    with connection() as conn:
        conn.execute(sql)

def load_customer(customer_id):
    with connection() as conn:
        return conn.execute("SELECT id AS customer_id, profile, source FROM customers WHERE id=%s", (customer_id,)).fetchone()

def load_customer_features(customer_id):
    with connection() as conn:
        return conn.execute("SELECT features, context FROM customer_feature_snapshots WHERE customer_id=%s", (customer_id,)).fetchone()

def save_assessment(customer_id, profile, loan, assessment_date, result, source_applicant_id=None, prepared_features=None):
    is_new = customer_id is None and source_applicant_id is None
    # The context manager commits all three records together, or rolls them back.
    with connection() as conn:
        if source_applicant_id is not None:
            # Serialize registration for this source ID to avoid duplicate mappings.
            conn.execute("SELECT pg_advisory_xact_lock(%s)",(source_applicant_id,))
            link=conn.execute("SELECT customer_id FROM dataset_customer_links WHERE source_applicant_id=%s",(source_applicant_id,)).fetchone()
            if link:
                customer_id=link["customer_id"]
            else:
                customer_id=conn.execute("INSERT INTO customers(profile,source) VALUES(%s,%s) RETURNING id",(Jsonb(profile),"prepared_training_dataset")).fetchone()["id"]
                conn.execute("INSERT INTO dataset_customer_links(source_applicant_id,customer_id) VALUES(%s,%s)",(source_applicant_id,customer_id))
        if is_new:
            customer_id = conn.execute("INSERT INTO customers (profile,source) VALUES (%s,%s) RETURNING id", (Jsonb(profile), "assessment")).fetchone()["id"]
            if prepared_features is not None:
                context = {"customer_profile": profile, "loan_request": loan, "application_date": assessment_date}
                conn.execute("INSERT INTO customer_feature_snapshots (customer_id,features,context) VALUES (%s,%s,%s)",
                             (customer_id, Jsonb(prepared_features), Jsonb(context)))
        application_id = conn.execute("INSERT INTO loan_applications (customer_id,profile,loan,assessment_date,source_applicant_id) VALUES (%s,%s,%s,%s,%s) RETURNING id", (customer_id,Jsonb(profile),Jsonb(loan),assessment_date,source_applicant_id)).fetchone()["id"]
        assessment_id = conn.execute("INSERT INTO assessments (application_id,result) VALUES (%s,%s) RETURNING id", (application_id,Jsonb(result))).fetchone()["id"]
    return {**result,"customer_type":"new" if is_new else "existing","customer_id":source_applicant_id if source_applicant_id is not None else customer_id,
            "registered_customer_id":customer_id,"dataset_applicant_id":source_applicant_id,
            "application_id":application_id,"assessment_id":assessment_id,"loan_request":loan,
            "assessment_status":"assessed","saved":True,"storage_configured":True}

# Each application contributes only its latest assessment, using saved boundaries.
LATEST_ASSESSMENT = """LEFT JOIN LATERAL
    (SELECT id, result FROM assessments WHERE application_id=l.id ORDER BY id DESC LIMIT 1) a ON TRUE"""
SCORE = "(a.result->>'risk_score')::double precision"
UPPER = "(a.result->>'threshold')::double precision"
LOWER = "COALESCE((a.result->>'attention_threshold')::double precision, " + str(float(POLICY["attention_threshold"])) + ")"
AT_RISK = SCORE + " >= " + UPPER
ATTENTION = SCORE + " >= " + LOWER + " AND " + SCORE + " < " + UPPER
LOW_RISK = SCORE + " < " + LOWER
BAND_CASE = "CASE WHEN a.id IS NULL THEN NULL WHEN " + AT_RISK + " THEN 'risk' WHEN " + ATTENTION + " THEN 'needs_attention' WHEN " + LOW_RISK + " THEN 'lower_risk' ELSE NULL END"


def overview():
    with connection() as conn:
        return conn.execute("""SELECT count(*) AS total_applications,
            count(*) FILTER (WHERE """ + AT_RISK + """) AS risk_applications,
            count(*) FILTER (WHERE """ + ATTENTION + """) AS needs_attention_applications,
            count(*) FILTER (WHERE """ + LOW_RISK + """) AS lower_risk_applications,
            COALESCE(sum((l.loan->>'requested_credit_amount')::numeric)
                FILTER (WHERE """ + LOW_RISK + """), 0) AS approved_loan_amount
            FROM loan_applications l """ + LATEST_ASSESSMENT + " WHERE NOT l.is_demo").fetchone()


def activity(days):
    end=date.today(); start=end-timedelta(days=days-1)
    with connection() as conn:
        submitted=conn.execute("SELECT submitted_at::date AS day,count(*) AS n FROM loan_applications WHERE NOT is_demo AND submitted_at::date BETWEEN %s AND %s GROUP BY 1",(start,end)).fetchall()
        assessed=conn.execute("SELECT day,count(*) AS n FROM (SELECT min(a.created_at)::date AS day FROM assessments a JOIN loan_applications l ON l.id=a.application_id WHERE NOT l.is_demo GROUP BY application_id) t WHERE day BETWEEN %s AND %s GROUP BY day",(start,end)).fetchall()
    submitted={r["day"]:r["n"] for r in submitted}; assessed={r["day"]:r["n"] for r in assessed}
    return {"days":days,"items":[{"date":start+timedelta(days=i),"submitted":submitted.get(start+timedelta(days=i),0),"assessed":assessed.get(start+timedelta(days=i),0)} for i in range(days)]}

def list_assessments(status, limit, offset):
    condition={"all":"TRUE", "assessed":"a.id IS NOT NULL", "awaiting":"a.id IS NULL",
               "risk":AT_RISK, "needs_attention":ATTENTION, "lower_risk":LOW_RISK}[status]
    source=" FROM loan_applications l " + LATEST_ASSESSMENT + " WHERE NOT l.is_demo AND (" + condition + ")"
    with connection() as conn:
        total=conn.execute("SELECT count(*) AS n"+source).fetchone()["n"]
        items=conn.execute("""SELECT l.id AS application_id,l.customer_id,l.source_applicant_id AS dataset_applicant_id,l.submitted_at,
            l.loan->'requested_credit_amount' AS requested_credit_amount,
            a.id AS assessment_id,
            CASE WHEN a.id IS NULL THEN 'awaiting' ELSE 'assessed' END AS assessment_status,
            """+BAND_CASE+" AS risk_status"+source+
            " ORDER BY l.submitted_at DESC,l.id DESC LIMIT %s OFFSET %s",(limit,offset)).fetchall()
    return {"items":items,"total":total,"limit":limit,"offset":offset,"status":status}


def get_assessment(assessment_id):
    with connection() as conn:
        row=conn.execute("""SELECT a.id AS assessment_id,a.application_id,l.customer_id,
          l.source_applicant_id AS dataset_applicant_id,l.loan AS loan_request,a.result,a.created_at
          FROM assessments a JOIN loan_applications l ON l.id=a.application_id WHERE a.id=%s""",(assessment_id,)).fetchone()
    if row:
        result = row.pop("result")
        details = risk_details(result["risk_score"], result["threshold"]) if "risk_status" not in result else {}
        return {**result, **details, **row, "saved":True,"assessment_status":"assessed"}
    return None

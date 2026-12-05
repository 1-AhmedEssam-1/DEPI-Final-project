"""PostgreSQL persistence. Credentials stay in backend/.env, outside Git."""
import os
from datetime import date, timedelta
from pathlib import Path
from dotenv import load_dotenv
import psycopg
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

def save_assessment(customer_id, profile, loan, assessment_date, result):
    is_new = customer_id is None
    # The context manager commits all three records together, or rolls them back.
    with connection() as conn:
        if is_new:
            customer_id = conn.execute("INSERT INTO customers (profile,source) VALUES (%s,%s) RETURNING id", (Jsonb(profile), "assessment")).fetchone()["id"]
        application_id = conn.execute("INSERT INTO loan_applications (customer_id,profile,loan,assessment_date) VALUES (%s,%s,%s,%s) RETURNING id", (customer_id,Jsonb(profile),Jsonb(loan),assessment_date)).fetchone()["id"]
        assessment_id = conn.execute("INSERT INTO assessments (application_id,result) VALUES (%s,%s) RETURNING id", (application_id,Jsonb(result))).fetchone()["id"]
    return {**result,"customer_type":"new" if is_new else "existing","customer_id":customer_id,
            "application_id":application_id,"assessment_id":assessment_id,
            "assessment_status":"assessed","saved":True,"storage_configured":True}

def overview():
    with connection() as conn:
        return conn.execute("""SELECT count(*) AS total_applications,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM assessments a WHERE a.application_id=l.id)) AS assessed_applications,
            count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM assessments a WHERE a.application_id=l.id)) AS awaiting_assessment
            FROM loan_applications l""").fetchone()

def activity(days):
    end=date.today(); start=end-timedelta(days=days-1)
    with connection() as conn:
        submitted=conn.execute("SELECT submitted_at::date AS day,count(*) AS n FROM loan_applications WHERE submitted_at::date BETWEEN %s AND %s GROUP BY 1",(start,end)).fetchall()
        assessed=conn.execute("SELECT day,count(*) AS n FROM (SELECT min(created_at)::date AS day FROM assessments GROUP BY application_id) t WHERE day BETWEEN %s AND %s GROUP BY day",(start,end)).fetchall()
    submitted={r["day"]:r["n"] for r in submitted}; assessed={r["day"]:r["n"] for r in assessed}
    return {"days":days,"items":[{"date":start+timedelta(days=i),"submitted":submitted.get(start+timedelta(days=i),0),"assessed":assessed.get(start+timedelta(days=i),0)} for i in range(days)]}

def list_assessments(status, limit, offset):
    condition={"all":"TRUE","assessed":"EXISTS (SELECT 1 FROM assessments a WHERE a.application_id=l.id)","awaiting":"NOT EXISTS (SELECT 1 FROM assessments a WHERE a.application_id=l.id)"}[status]
    with connection() as conn:
        total=conn.execute("SELECT count(*) AS n FROM loan_applications l WHERE "+condition).fetchone()["n"]
        items=conn.execute("""SELECT l.id AS application_id,l.customer_id,l.submitted_at,
            l.loan->'requested_credit_amount' AS requested_credit_amount,
            a.id AS assessment_id, CASE WHEN a.id IS NULL THEN 'awaiting' ELSE 'assessed' END AS assessment_status
            FROM loan_applications l LEFT JOIN LATERAL
            (SELECT id FROM assessments WHERE application_id=l.id ORDER BY id DESC LIMIT 1) a ON TRUE
            WHERE """+condition+" ORDER BY l.submitted_at DESC,l.id DESC LIMIT %s OFFSET %s",(limit,offset)).fetchall()
    return {"items":items,"total":total,"limit":limit,"offset":offset,"status":status}

def get_assessment(assessment_id):
    with connection() as conn:
        row=conn.execute("""SELECT a.id AS assessment_id,a.application_id,l.customer_id,a.result,a.created_at
          FROM assessments a JOIN loan_applications l ON l.id=a.application_id WHERE a.id=%s""",(assessment_id,)).fetchone()
    if row:
        return {**row.pop("result"),**row,"saved":True,"assessment_status":"assessed"}
    return None

from pathlib import Path
import sys
from contextlib import contextmanager
from unittest.mock import patch
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root));sys.path.insert(0,str(root/"tmp/backend_dependencies"))
from psycopg.types.json import Jsonb
from backend.app.services import storage
conn=storage.connection()
@contextmanager
def use_transaction():
    yield conn
try:
    # Isolated schema and rollback: existing demo/business records stay unchanged.
    conn.execute("CREATE SCHEMA risk_check_transaction")
    conn.execute("SET LOCAL search_path TO risk_check_transaction")
    conn.execute((root/"backend/schema.sql").read_text())
    customer=conn.execute("INSERT INTO customers(profile,source) VALUES ('{}','test') RETURNING id").fetchone()["id"]
    apps=[]
    for i in range(5):
        app=conn.execute("INSERT INTO loan_applications(customer_id,profile,loan,assessment_date) VALUES(%s,'{}','{}',CURRENT_DATE) RETURNING id",(customer,)).fetchone()["id"]
        apps.append(app)
    for app,amount in zip(apps,[12500.5,501.25,99999,88888,77777]):
        conn.execute("UPDATE loan_applications SET loan=%s WHERE id=%s",(Jsonb({"requested_credit_amount":amount}),app))
    for app,score in zip(apps,[0.1,0.5,0.3,storage.POLICY["attention_threshold"]]):
        conn.execute("INSERT INTO assessments(application_id,result) VALUES(%s,%s)",(app,Jsonb({"risk_score":score,"threshold":0.3})))
    with patch.object(storage,"connection",use_transaction):
        # Unscored is not green; demo amounts are excluded even with a green score.
        conn.execute("UPDATE loan_applications SET is_demo=true WHERE id=%s", (apps[4],))
        conn.execute("INSERT INTO assessments(application_id,result) VALUES(%s,%s)",(apps[4],Jsonb({"risk_score":0.05,"threshold":0.3})))
        assert storage.overview()=={"total_applications":4,"risk_applications":2,"needs_attention_applications":1,"lower_risk_applications":1,"approved_loan_amount":12500.5}
        assert storage.list_assessments("risk",10,0)["total"]==2
        assert all(r["risk_status"]=="risk" for r in storage.list_assessments("risk",10,0)["items"])
        assert storage.list_assessments("needs_attention",10,0)["total"]==1
        assert storage.list_assessments("lower_risk",10,0)["total"]==1
        conn.execute("UPDATE loan_applications SET is_demo=false WHERE id=%s", (apps[4],))
        conn.execute("DELETE FROM assessments WHERE application_id=%s", (apps[4],))
        assert storage.list_assessments("awaiting",10,0)["items"][0]["risk_status"] is None
        conn.execute("INSERT INTO assessments(application_id,result) VALUES(%s,%s)",(apps[1],Jsonb({"risk_score":0.2,"threshold":0.3})))
        assert storage.overview()["risk_applications"]==1
        assert storage.list_assessments("risk",10,0)["total"]==1
        assert storage.list_assessments("assessed",10,0)["total"]==4
        assert storage.overview()["approved_loan_amount"]==12500.5
        # Latest result takes a formerly green application out of the amount.
        conn.execute("INSERT INTO assessments(application_id,result) VALUES(%s,%s)",(apps[0],Jsonb({"risk_score":0.2,"threshold":0.3})))
        assert storage.overview()["approved_loan_amount"]==0
        # Two green assessments of one application must sum its amount only once.
        for _ in range(2):
            conn.execute("INSERT INTO assessments(application_id,result) VALUES(%s,%s)",(apps[1],Jsonb({"risk_score":0.05,"threshold":0.3})))
        assert storage.overview()["approved_loan_amount"]==501.25
    print("PASS: green/yellow/red boundaries, demos excluded, unassessed not green, latest assessment, filters and exact green-only amount without double counting. Rolled back test records.")
finally:
    conn.rollback();conn.close()
print("Current overview:",storage.overview())

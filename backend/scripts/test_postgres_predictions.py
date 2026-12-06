"""Run real saved-model inference for two clearly labeled integration demo cases.
Creates demo business records in PostgreSQL; never fits or edits models.
"""
from pathlib import Path
from datetime import date, timedelta
import json
import sys
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root)); sys.path.insert(0,str(root/"tmp/backend_dependencies"))
import pandas as pd
import pyarrow.parquet as pq
from psycopg.types.json import Jsonb
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services import storage
from backend.tests.test_saved_predictions import json_features
from backend.app.schemas import LoanRequest

storage.initialize()
with TestClient(app) as client:
    bundle=app.state.models
    # Both cases use complete dataset fixtures, not fabricated credit histories.
    rows=next(pq.ParquetFile(bundle["feature_path"]).iter_batches(batch_size=100)).to_pandas()
    cases=[]
    for _,row in rows.iterrows():
        v=json_features(row[bundle["features"]])
        if v["CNT_FAM_MEMBERS"] is None or v["AMT_INCOME_TOTAL"]<=0:
            continue
        today=date.today()
        birth=today-timedelta(days=round(v["AGE_YEARS"]*365.25))
        employment=v["EMPLOYMENT_YEARS"]
        start=(today-timedelta(days=round(employment*365.25))).isoformat() if employment is not None and employment>=0 else None
        car=v["FLAG_OWN_CAR"]=="Y"
        profile={
          "personal_information":{"date_of_birth":birth.isoformat(),"family_status":v["NAME_FAMILY_STATUS"],"number_of_children":int(v["CNT_CHILDREN"]),"household_size":int(v["CNT_FAM_MEMBERS"])},
          "education_and_employment":{"education_level":v["NAME_EDUCATION_TYPE"],"income_type":v["NAME_INCOME_TYPE"],"occupation":v["OCCUPATION_TYPE"],"employment_start_date":start},
          "financial_profile":{"total_income":v["AMT_INCOME_TOTAL"],"housing_situation":v["NAME_HOUSING_TYPE"],"owns_property":v["FLAG_OWN_REALTY"]=="Y","owns_car":car,"car_age_years":int(v["OWN_CAR_AGE"]) if car and v["OWN_CAR_AGE"] is not None else None}}
        loan=LoanRequest(requested_credit_amount=v["AMT_CREDIT"],contract_type=v["NAME_CONTRACT_TYPE"],goods_price=v["AMT_GOODS_PRICE"],quoted_annuity=v["AMT_ANNUITY"]).model_dump(mode="json")
        cases.append((profile,loan,v,int(row["SK_ID_CURR"])))
        if len(cases)==2: break
    assert len(cases)==2
    profile,loan,features,source_id=cases[0]
    context={"customer_profile":profile,"loan_request":loan,"application_date":date.today().isoformat()}
    with storage.connection() as conn:
        customer_id=conn.execute("INSERT INTO customers(profile,source) VALUES(%s,%s) RETURNING id",(Jsonb(profile),"integration_demo_dataset_"+str(source_id))).fetchone()["id"]
        conn.execute("INSERT INTO customer_feature_snapshots(customer_id,features,context) VALUES(%s,%s,%s)",(customer_id,Jsonb(features),Jsonb(context)))
    lookup=client.get(f"/api/v1/customers/{customer_id}"); assert lookup.status_code==200,lookup.text
    existing={"customer_type":"existing","customer_id":customer_id,"loan_request":loan}
    profile,loan,features,source_id=cases[1]
    new={"customer_type":"new","customer_profile":profile,"loan_request":loan,"prepared_features":features}
    before=client.get("/api/v1/overview").json()
    results={}
    for name,body in [("existing",existing),("new",new)]:
        response=client.post("/api/v1/assessments",json=body)
        assert response.status_code==200,response.text
        result=response.json(); assert result["saved"] and result["assessment_id"]
        assert client.get(f"/api/v1/assessments/{result['assessment_id']}").json()["risk_score"]==result["risk_score"]
        assert client.get(f"/api/v1/customers/{result['customer_id']}").status_code==200
        results[name]=result
    assert results["new"]["customer_id"]!=customer_id
    after=client.get("/api/v1/overview").json()
    assert after["total_applications"]==before["total_applications"]+2
    assert client.get("/api/v1/overview/activity?days=7").status_code==200
    assert client.get("/api/v1/assessments?status=assessed").json()["total"]>=2
    # Changed terms cannot silently reuse the saved snapshot.
    existing["loan_request"]={**existing["loan_request"],"requested_credit_amount":loan["requested_credit_amount"]+12345}
    assert client.post("/api/v1/assessments",json=existing).status_code==422
    short={k:v for k,v in new.items() if k!="prepared_features"}
    assert client.post("/api/v1/assessments",json=short).status_code==422
    # These are integration demos, so exclude them from live business counters.
    with storage.connection() as conn:
        conn.execute("UPDATE loan_applications SET is_demo=true WHERE id IN (%s,%s)",
                     (results["existing"]["application_id"],results["new"]["application_id"]))
    results["overview"]=client.get("/api/v1/overview").json()
    results["note"]="Integration demo: complete dataset fixtures. New means newly registered business record, not validated cold-start scoring from the short form."
    (root/"tmp/postgres_prediction_results.json").write_text(json.dumps(results,indent=2))
    (root/"tmp/postgres_new_assessment_request.json").write_text(json.dumps(new,indent=2))
    print(json.dumps(results,indent=2))

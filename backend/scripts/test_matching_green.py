"""Compare existing/new modes using identical complete green fixture inputs.
Runs real HTTP predictions; marks created applications as demos afterwards.
"""
from pathlib import Path
from decimal import Decimal
import sys,json,math
from urllib.request import Request,urlopen
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root));sys.path.insert(0,str(root/"tmp/backend_dependencies"))
from backend.app.services import storage

BASE="http://127.0.0.1:8000"
def call(path,body=None):
    data=json.dumps(body).encode() if body is not None else None
    request=Request(BASE+path,data=data,headers={"Content-Type":"application/json"})
    with urlopen(request,timeout=60) as response:
        return json.load(response)

source=json.loads((root/"tmp/postgres_prediction_results.json").read_text())["existing"]
customer_id=source["customer_id"]
snapshot=storage.load_customer_features(customer_id)
assert snapshot, "The existing demo customer needs its complete verified fixture."
context=snapshot["context"]
profile=call(f"/api/v1/customers/{customer_id}")["profile"]
assert profile==context["customer_profile"]
reference=call(f"/api/v1/assessments/{source['assessment_id']}")
assert reference["risk_status"]=="lower_risk", "Fixture is not a known green result."
common={"loan_request":context["loan_request"],"assessment_date":context["application_date"]}
bodies={
 "existing":{"customer_type":"existing","customer_id":customer_id,**common},
 "new":{"customer_type":"new","customer_profile":profile,"prepared_features":snapshot["features"],**common}}
results={"reference_assessment_id":source["assessment_id"],"before":call("/api/v1/overview"),"cases":{}}
created=[]
try:
    for name,body in bodies.items():
        result=call("/api/v1/assessments",body)
        created.append(result["application_id"])
        results["cases"][name]=result
        assert result["saved"] and result["risk_status"]=="lower_risk" and result["risk_color"]=="green",result
        assert result["risk_score"]<result["attention_threshold"]<result["threshold"]
        assert math.isclose(result["risk_score"],reference["risk_score"],rel_tol=0,abs_tol=1e-12)
        saved=call(f"/api/v1/assessments/{result['assessment_id']}")
        assert saved["risk_status"]=="lower_risk" and saved["risk_score"]==result["risk_score"]
    old=results["cases"]["existing"]; new=results["cases"]["new"]
    assert old["customer_id"]==customer_id and new["customer_id"]!=customer_id
    assert old["risk_score"]==new["risk_score"]
    assert old["individual_scores"]==new["individual_scores"]
    during=call("/api/v1/overview");before=results["before"]
    assert during["total_applications"]==before["total_applications"]+2
    assert during["lower_risk_applications"]==before["lower_risk_applications"]+2
    assert during["risk_applications"]==before["risk_applications"]
    assert during["needs_attention_applications"]==before["needs_attention_applications"]
    expected=Decimal(str(before["approved_loan_amount"]))+2*Decimal(str(common["loan_request"]["requested_credit_amount"]))
    assert Decimal(str(during["approved_loan_amount"]))==expected
    results["during_demo_test"]=during
    results["requested_amount_each"]=common["loan_request"]["requested_credit_amount"]
    results["passed"]=True
finally:
    # Preserve evidence, but do not leave demo applications in business counters.
    if created:
        with storage.connection() as conn:
            conn.execute("UPDATE loan_applications SET is_demo=true WHERE id=ANY(%s)",(created,))
    results["after_demo_exclusion"]=call("/api/v1/overview")
    results["note"]="Same complete dataset fixture in both modes, using the fixture assessment date. Confirms inference consistency and storage, not repayment accuracy or short-form cold-start performance."
    (root/"tmp/matching_green_test_results.json").write_text(json.dumps(results,indent=2))
    for name,body in bodies.items():
        (root/f"tmp/matching_green_{name}_request.json").write_text(json.dumps(body,indent=2))
print(json.dumps(results,indent=2))

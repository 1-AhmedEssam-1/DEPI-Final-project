"""Live dataset lookup + prediction/storage check. Created loans become demos."""
from pathlib import Path
import sys,json
from urllib.request import urlopen,Request
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root));sys.path.insert(0,str(root/"tmp/backend_dependencies"))
from backend.app.services import storage
base="http://127.0.0.1:8000"
def call(path,body=None):
 data=json.dumps(body).encode() if body is not None else None
 with urlopen(Request(base+path,data=data,headers={"Content-Type":"application/json"}),timeout=60) as response:
  return json.load(response)
source=call("/api/v1/customers/100002")
assert source["source"]=="prepared_training_dataset" and "TARGET" not in source
before=call("/api/v1/overview")
created=[];results={"lookup":source,"before":before}
try:
 for name,loan in [("original",source["loan_request"]),("changed",{**source["loan_request"],"requested_credit_amount":source["loan_request"]["requested_credit_amount"]*1.1,"quoted_annuity":None,"goods_price":None})]:
  result=call("/api/v1/assessments",{"customer_type":"existing","customer_id":100002,"loan_request":loan})
  created.append(result["application_id"])
  assert result["saved"] and result["dataset_applicant_id"]==100002
  assert result["customer_id"]==100002 and result["registered_customer_id"]!=100002
  results[name]=result
 assert results["original"]["registered_customer_id"]==results["changed"]["registered_customer_id"]
 assert call("/api/v1/overview")["total_applications"]==before["total_applications"]+2
 results["passed"]=True
finally:
 if created:
  with storage.connection() as conn:
   conn.execute("UPDATE loan_applications SET is_demo=true WHERE id=ANY(%s)",(created,))
 results["after_demo_exclusion"]=call("/api/v1/overview")
 (root/"tmp/training_lookup_results.json").write_text(json.dumps(results,indent=2))
print(json.dumps(results,indent=2))

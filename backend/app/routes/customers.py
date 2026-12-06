"""Find a registered customer or a prepared training applicant by source."""
from fastapi import APIRouter, HTTPException, Path, Request
from backend.app.schemas import CustomerSource
from backend.app.services import storage
from backend.app.services.training_customers import load_training_customer
router=APIRouter(prefix="/api/v1/customers",tags=["Customers"])

@router.get("/{customer_id}")
def get_customer(request: Request, customer_id: int = Path(gt=0,le=2_147_483_647), source: CustomerSource = "dataset"):
    if source == "registered":
        customer = storage.load_customer(customer_id)
        if customer is None:
            raise HTTPException(404, "Registered customer not found.")
        snapshot = storage.load_customer_features(customer_id)
        if snapshot:
            customer["loan_request"] = snapshot["context"].get("loan_request")
        return customer
    try:
        customer=load_training_customer(customer_id,request.app.state.models)
    except LookupError as error:
        raise HTTPException(404,str(error)) from error
    # React gets the display profile and original loan, not the label or 537 inputs.
    return {key:value for key,value in customer.items() if key!="features"}

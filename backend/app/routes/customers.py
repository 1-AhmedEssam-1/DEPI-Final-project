"""Find an existing dataset applicant anywhere in the prepared training table."""
from fastapi import APIRouter, HTTPException, Path, Request
from backend.app.services.training_customers import load_training_customer
router=APIRouter(prefix="/api/v1/customers",tags=["Customers"])

@router.get("/{customer_id}")
def get_customer(request: Request, customer_id: int = Path(gt=0,le=2_147_483_647)):
    try:
        customer=load_training_customer(customer_id,request.app.state.models)
    except LookupError as error:
        raise HTTPException(404,str(error)) from error
    # React gets the display profile and original loan, not the label or 537 inputs.
    return {key:value for key,value in customer.items() if key!="features"}

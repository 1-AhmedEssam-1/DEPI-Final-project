"""Existing-customer lookup, ready for the future storage connection."""

from fastapi import APIRouter, HTTPException, Path

from backend.app.services import storage

router = APIRouter(prefix="/api/v1/customers", tags=["Customers"])


@router.get("/{customer_id}")
def get_customer(customer_id: int = Path(gt=0, le=2_147_483_647)):
    record = storage.load_customer(customer_id)
    if record is None:
        raise HTTPException(404, "Customer not found.")
    return record

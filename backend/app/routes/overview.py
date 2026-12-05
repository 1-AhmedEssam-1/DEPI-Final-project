"""Overview contracts. Real business counts remain unavailable without storage."""

from fastapi import APIRouter, HTTPException, Query

from backend.app.services import storage

router = APIRouter(prefix="/api/v1", tags=["Overview"])


@router.get("/overview")
def overview():
    # Do not return invented zeros or the Kaggle population as business activity.
    return storage.overview()


@router.get("/overview/activity")
def activity(days: int = Query(default=7)):
    if days not in (7, 30):
        raise HTTPException(422, "Choose 7 or 30 days.")
    return storage.activity(days)

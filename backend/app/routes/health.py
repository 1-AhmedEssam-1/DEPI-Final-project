"""A simple readiness check for the running backend."""

from fastapi import APIRouter, Request, HTTPException

from backend.app.schemas import HealthResponse
from backend.app.services import storage

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["Health"])
def health(request: Request):
    bundle = request.app.state.models
    return {
        "status": "ready",
        "models_loaded": True,
        "model_version": bundle["model_version"],
    }


@router.get("/ready", tags=["Health"])
def ready(request: Request):
    loaded = request.app.state.models is not None
    if not loaded:
        raise HTTPException(503, "Models are not ready.")
    if storage.is_configured():
        with storage.connection() as conn:
            conn.execute("SELECT 1 FROM customers LIMIT 1")
    return {
        "ready": True, "models_loaded": True,
        "storage_configured": storage.is_configured(),
        "business_workflow_ready": storage.is_configured(),
        "note": "Models ready. Customer lookup and saved activity use PostgreSQL when configured.",
    }

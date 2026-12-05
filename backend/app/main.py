"""Start from the project root: python -m uvicorn backend.app.main:app --reload"""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.app.routes import health, predictions, overview, customers, assessments, models
from backend.app.services import storage
from backend.app.services.reporting import load_dataset_summary
from backend.app.services.model_loader import load_models, read_json, CONFIG_PATH


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load models once, not again for every prediction request.
    app.state.models = load_models()
    app.state.dataset_summary = load_dataset_summary(app.state.models)
    yield
    app.state.models = None


app = FastAPI(
    title="Alternative Credit Scoring API",
    description="New/existing customer assessment, PostgreSQL persistence, v2 prediction and model KPIs.",
    version="3.0.0",
    lifespan=lifespan,
)

# Allow a local React frontend to call the API from a different port.
config = read_json(CONFIG_PATH)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config["frontend_origins"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.include_router(health.router)
app.include_router(predictions.router)
app.include_router(overview.router)
app.include_router(customers.router)
app.include_router(assessments.router)
app.include_router(models.router)


@app.exception_handler(storage.StorageNotConfigured)
async def storage_unavailable(request: Request, error: storage.StorageNotConfigured):
    return JSONResponse(status_code=503, content={"detail": {
        "code": "storage_not_configured", "message": str(error),
        "storage_configured": False,
    }})


@app.exception_handler(storage.StorageUnavailable)
async def database_unavailable(request: Request, error: storage.StorageUnavailable):
    return JSONResponse(status_code=503, content={"detail": {
        "code": "storage_unavailable", "message": str(error), "storage_configured": True,
    }})

"""Prediction endpoints: the frontend calls these addresses."""

from fastapi import APIRouter, HTTPException, Request

from backend.app.schemas import ApplicantRequest, FeatureRequest, PredictionResponse, FeatureListResponse
from backend.app.services.feature_loader import load_applicant, prepare_features
from backend.app.services.predictor import predict

router = APIRouter(prefix="/predict", tags=["Predictions"])


@router.post("", response_model=PredictionResponse)
def predict_applicant(body: ApplicantRequest, request: Request):
    """Demo: retrieve an existing prepared applicant using their ID."""
    bundle = request.app.state.models
    try:
        features = load_applicant(body.applicant_id, bundle)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return predict(features, bundle, body.applicant_id)


@router.get("/features", response_model=FeatureListResponse)
def required_features(request: Request):
    """List the feature contract for prepared new-applicant requests."""
    bundle = request.app.state.models
    return {
        "model_version": bundle["model_version"],
        "feature_count": len(bundle["features"]),
        "numeric_features": bundle["numeric_features"],
        "categorical_features": bundle["categorical_features"],
        "note": "Supply every feature. Use null for unknown values. Raw application/history processing is not provided by this endpoint.",
    }


@router.post("/features", response_model=PredictionResponse)
def predict_prepared_applicant(body: FeatureRequest, request: Request):
    """Score a new applicant after their complete feature record is prepared."""
    bundle = request.app.state.models
    try:
        features = prepare_features(body.features, bundle)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return predict(features, bundle, body.applicant_id)

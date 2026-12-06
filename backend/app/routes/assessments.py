"""One assessment flow: new customer or existing customer, plus a new loan."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Path, Query, Request

from backend.app.schemas import AssessmentCreate, CustomerProfile
from backend.app.services import storage
from backend.app.services.feature_builder import build_features, MissingFeatureData
from backend.app.services.predictor import predict
from backend.app.services.training_customers import load_training_customer, loan_features

router = APIRouter(prefix="/api/v1/assessments", tags=["Assessments"])


@router.post("")
def create_assessment(body: AssessmentCreate, request: Request):
    if body.customer_type == "existing" and body.customer_source != "registered":
        try:
            customer=load_training_customer(body.customer_id,request.app.state.models)
        except LookupError as error:
            raise HTTPException(404,str(error)) from error
        if body.prepared_features is not None:
            raise HTTPException(422,"Existing dataset applicants use their verified training row; omit prepared_features.")
        try:
            features, loan=loan_features(customer,body.loan_request.model_dump(mode="json"),request.app.state.models)
        except ValueError as error:
            raise HTTPException(422,str(error)) from error
        result=predict(features,request.app.state.models,body.customer_id)
        if storage.is_configured():
            result=storage.save_assessment(None,customer["profile"],loan,body.assessment_date.isoformat(),result,
                                           source_applicant_id=body.customer_id)
        else:
            result={**result,"customer_type":"existing","customer_id":body.customer_id,
                    "dataset_applicant_id":body.customer_id,"application_id":None,"assessment_id":None,
                    "saved":False,"storage_configured":False,"assessment_status":"scored_not_saved"}
        return {**result,"data_source":"prepared_training_dataset",
                "note":result["note"]+" Historical training-row demonstration, not independent evaluation or refreshed credit history."}
    if body.customer_type == "existing":
        customer = storage.load_customer(body.customer_id)
        if customer is None:
            raise HTTPException(404, "Registered customer not found.")
        try:
            profile = CustomerProfile.model_validate(customer["profile"]).model_dump(mode="json")
        except ValueError as error:
            raise HTTPException(422, "The stored customer profile is invalid: " + str(error)) from error
    else:
        profile = body.customer_profile.model_dump(mode="json")

    loan = body.loan_request.model_dump(mode="json")
    assessment_date = body.assessment_date.isoformat()
    birth = profile["personal_information"]["date_of_birth"]
    start = profile["education_and_employment"]["employment_start_date"]
    if birth >= assessment_date or (start and start > assessment_date):
        raise HTTPException(422, "Profile dates are inconsistent with the assessment date.")

    # A new loan is part of this assessment, not a separate frontend workflow.
    # The feature formulas still use application_date internally.
    feature_context = {
        "customer_profile": profile, "loan_request": loan,
        "application_date": assessment_date,
    }
    prepared = body.prepared_features
    if prepared is None and body.customer_type == "existing":
        snapshot = storage.load_customer_features(body.customer_id)
        if snapshot and snapshot["context"] == feature_context:
            prepared = snapshot["features"]
    try:
        features = build_features(feature_context, prepared, request.app.state.models)
    except MissingFeatureData as error:
        raise HTTPException(422, detail={
            "code": "feature_data_incomplete", "message": str(error),
            "assessment_status": "awaiting_data", "saved": False,
            "missing_feature_count": len(error.missing_features),
            "missing_features": error.missing_features,
        }) from error
    except ValueError as error:
        raise HTTPException(422, str(error)) from error

    prediction = predict(features, request.app.state.models)
    if storage.is_configured():
        if body.customer_type == "new":
            return storage.save_assessment(None, profile, loan, assessment_date, prediction,
                                           prepared_features=prepared)
        return storage.save_assessment(body.customer_id, profile, loan, assessment_date, prediction)

    # Complete supplied features can produce a genuine score without storage.
    # Do not pretend that customer/application records were created or saved.
    return {
        **prediction,
        "customer_type": body.customer_type,
        "customer_id": body.customer_id,
        "assessment_id": None, "application_id": None,
        "assessment_status": "scored_not_saved",
        "saved": False, "storage_configured": False,
    }


@router.get("")
def list_assessments(status: Literal["all", "awaiting", "assessed", "risk", "needs_attention", "lower_risk"] = "all",
                     limit: int = Query(default=10, ge=1, le=100), offset: int = Query(default=0, ge=0)):
    return storage.list_assessments(status, limit, offset)


@router.get("/{assessment_id}")
def get_assessment(assessment_id: int = Path(gt=0, le=2_147_483_647)):
    record = storage.get_assessment(assessment_id)
    if record is None:
        raise HTTPException(404, "Assessment not found.")
    return record

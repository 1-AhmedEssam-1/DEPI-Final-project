"""Model KPIs are saved validation results, not live production performance."""

from fastapi import APIRouter, Request

from backend.app.services.reporting import experiment_results
from backend.app.services.risk_bands import POLICY

router = APIRouter(prefix="/api/v1/model", tags=["Model KPIs"])


@router.get("/info")
def model_info(request: Request):
    bundle = request.app.state.models
    return {
        "model_version": bundle["model_version"], "feature_count": len(bundle["features"]),
        "data_version": "recovered_history_plus_recent7_v2",
        "weights": bundle["weights"], "threshold": bundle["threshold"],
        "numeric_features": bundle["numeric_features"],
        "categorical_features": bundle["categorical_features"],
        "calibrated": False,
        "risk_band_policy": POLICY,
    }


@router.get("/experiments")
def experiments():
    results = experiment_results()
    return {"items": results, "total": len(results), "sort": "validation_average_precision_desc"}


@router.get("/metrics")
def model_metrics(request: Request):
    record = request.app.state.models["record"]
    metrics = record["metrics"]
    return {
        "selected_model": {
            "run_id": record["run_id"], "name": record["name"],
            "threshold": record["threshold"], "weights": record["weights"],
            "data_version": record["data_version"], "metrics": metrics,
            "validation_rows": sum(metrics[key] for key in ["true_negatives", "false_positives", "false_negatives", "true_positives"]),
        },
        "experiments": experiment_results(),
        "evaluation_split": "development_validation",
        "note": "Recorded validation metrics, not live repayment performance.",
    }

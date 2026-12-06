"""Run the three fitted models and average their scores using the saved weights."""

import math

import numpy as np
from catboost import Pool
from backend.app.services.risk_bands import risk_details


def predict(features, bundle, applicant_id=None):
    # Keep exactly the saved column order and the training-time numeric dtype.
    frame = features[bundle["features"]].copy()
    if len(frame) != 1:
        raise ValueError("This endpoint accepts one applicant at a time.")
    for name in bundle["numeric_features"]:
        frame[name] = frame[name].astype(np.float32)
    if np.isinf(frame[bundle["numeric_features"]].to_numpy()).any():
        raise ValueError("Numeric features must not contain infinity.")

    # The joblib pipelines fill/encode text themselves. Preserve numeric NaN.
    for name in bundle["categorical_features"]:
        values = frame[name].astype(object)
        frame[name] = values.where(values.notna(), np.nan)

    scores = {}
    for name, model in bundle["models"].items():
        if name == "catboost_v2":
            # CatBoost expects string categories and an explicit missing-text label.
            cat_frame = frame.copy()
            for column in bundle["categorical_features"]:
                cat_frame[column] = cat_frame[column].fillna("__MISSING__").astype(str)
            model_input = Pool(cat_frame, cat_features=bundle["categorical_features"], thread_count=1)
        else:
            model_input = frame
        positive_column = list(model.classes_).index(1)
        score = float(model.predict_proba(model_input)[0, positive_column])
        if not math.isfinite(score) or not 0 <= score <= 1:
            raise RuntimeError("The model returned an invalid score: " + name)
        scores[name] = score

    risk_score = sum(scores[name] * weight for name, weight in bundle["weights"].items())
    return {
        "applicant_id": applicant_id,
        "risk_score": risk_score,
        **risk_details(risk_score, bundle["threshold"]),
        "review_required": risk_score >= bundle["threshold"],
        "threshold": bundle["threshold"],
        "model_version": bundle["model_version"],
        "individual_scores": scores,
        "note": "Model risk score, not a calibrated default probability or a lending decision.",
    }

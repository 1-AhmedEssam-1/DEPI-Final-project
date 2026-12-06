"""Load the exact saved blend and its three models once at API startup."""

from pathlib import Path
import hashlib
import json
import math

import joblib
from catboost import CatBoostClassifier
from backend.app.services.risk_bands import POLICY


# This works on another computer too: no personal drive or username is stored.
PROJECT_ROOT = Path(__file__).resolve().parents[3]
CONFIG_PATH = PROJECT_ROOT / "backend/configs/model_config.json"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def project_path(relative_path):
    # Older Windows notebooks saved backslashes; normalize them for other systems.
    return PROJECT_ROOT / relative_path.replace("\\", "/")


def file_hash(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def load_models():
    config = read_json(CONFIG_PATH)
    blend_folder = project_path(config["blend_run_folder"])
    recipe = read_json(blend_folder / "recipe.json")
    blend_record = read_json(blend_folder / "run.json")

    # The selected threshold and weights come from the experiment, not new guesses.
    if recipe["weights"] != blend_record["weights"] or recipe["threshold"] != blend_record["threshold"]:
        raise ValueError("The saved blend recipe and run record disagree.")
    if recipe["source_runs"] != blend_record["source_runs"]:
        raise ValueError("The recipe refers to different source models.")
    if POLICY["model_version"] != blend_record["run_id"] or POLICY["risk_threshold"] != recipe["threshold"]:
        raise ValueError("Risk band policy does not match the selected saved blend.")
    weights = recipe["weights"]
    required_models = {"lightgbm_v2", "xgboost_v2", "catboost_v2"}
    if set(weights) != required_models or set(recipe["source_runs"]) != required_models:
        raise ValueError("This backend requires the selected three-model v2 blend.")
    if not all(math.isfinite(w) and w >= 0 for w in weights.values()) or not math.isclose(sum(weights.values()), 1):
        raise ValueError("Blend weights must be finite, nonnegative, and sum to one.")
    if not math.isfinite(recipe["threshold"]) or not 0 <= recipe["threshold"] <= 1:
        raise ValueError("The blend threshold must be between zero and one.")

    models = {}
    manifest = None
    data_manifest = None
    input_hashes = None
    for name, source in recipe["source_runs"].items():
        folder = project_path(source["run_folder"])
        record = read_json(folder / "run.json")
        current_manifest = read_json(folder / "feature_manifest.json")
        if record["run_id"] != source["run_id"] or record["status"] != "fitted_and_verified":
            raise ValueError("Wrong or incomplete saved model: " + name)
        if record["data_version"] != "recovered_history_plus_recent7_v2":
            raise ValueError("The model does not use the expected v2 data: " + name)

        if manifest is None:
            manifest = current_manifest
            data_manifest = record["data_manifest"]
            input_hashes = record["input_sha256"]
        else:
            for key in ["input_features", "numeric_features", "categorical_features"]:
                if current_manifest[key] != manifest[key]:
                    raise ValueError("The models expect different features: " + name)
            if record["input_sha256"] != input_hashes or record["data_manifest"] != data_manifest:
                raise ValueError("The models were trained on different data versions.")

        if name == "catboost_v2":
            # CatBoost was saved in its native format, not as a joblib pipeline.
            model = CatBoostClassifier()
            model.load_model(str(folder / "model.cbm"))
        else:
            model = joblib.load(folder / "model.joblib")
        models[name] = model

    features = manifest["input_features"]
    numeric = manifest["numeric_features"]
    categorical = manifest["categorical_features"]
    if len(features) != config["expected_feature_count"] or len(set(features)) != len(features):
        raise ValueError("Unexpected model feature count or duplicate names.")
    if set(numeric) & set(categorical) or set(numeric) | set(categorical) != set(features):
        raise ValueError("The feature manifest is inconsistent.")

    feature_path = project_path(config["feature_table_path"])
    expected = [item for item in data_manifest["outputs"] if item["file"] == feature_path.name]
    if len(expected) != 1 or file_hash(feature_path) != expected[0]["sha256"]:
        raise ValueError("The prepared applicant file does not match the selected v2 data.")

    return {
        "models": models,
        "weights": weights,
        "threshold": recipe["threshold"],
        "model_version": blend_record["run_id"],
        "features": features,
        "numeric_features": numeric,
        "categorical_features": categorical,
        "feature_path": feature_path,
        "record": blend_record,
    }

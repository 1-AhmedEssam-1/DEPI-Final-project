"""Small local experiment log shared by the three learning notebooks."""
from pathlib import Path
from datetime import datetime, timezone
import csv
import hashlib
import importlib.metadata
import json
import shutil
import uuid

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (accuracy_score, precision_score, recall_score,
                             f1_score, roc_auc_score, average_precision_score,
                             confusion_matrix, roc_curve)


def _json_value(value):
    if isinstance(value, np.generic):
        return value.item()
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, Path):
        return str(value)
    return repr(value)


def _sha(path):
    with Path(path).open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def save_experiment(project_root, family, name, model, X_valid, y_valid,
                    application_ids, threshold=0.5, probabilities=None,
                    threshold_source="fixed before evaluation", extras=None):
    """Save one fitted configuration and operating threshold as a new run.

    Run this after changing settings AND refitting. Existing runs are immutable.
    The model accepts the prepared combined feature layout, not raw applications.
    """
    root = Path(project_root)
    truth = np.asarray(y_valid)
    ids = np.asarray(application_ids)
    assert len(ids) == len(truth) == X_valid.shape[0]
    assert pd.Index(ids).is_unique and pd.notna(ids).all()
    assert set(np.unique(truth)) == {0, 1}
    assert np.isfinite(threshold) and 0 <= threshold <= 1
    positive_column = list(model.classes_).index(1)
    if probabilities is None:
        probabilities = model.predict_proba(X_valid)[:, positive_column]
    probabilities = np.asarray(probabilities)
    assert probabilities.shape == truth.shape
    assert np.isfinite(probabilities).all()
    assert ((probabilities >= 0) & (probabilities <= 1)).all()
    sample_positions = np.linspace(0, len(truth) - 1, min(32, len(truth)), dtype=int)
    np.testing.assert_allclose(
        probabilities[sample_positions],
        model.predict_proba(X_valid[sample_positions])[:, positive_column],
        rtol=1e-6, atol=1e-7,
    )
    manifest_path = root / "artifacts/metadata/combined/manifest.json"
    source_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert model.n_features_in_ == X_valid.shape[1] == len(source_manifest["transformed_features"])
    prediction = (probabilities >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(truth, prediction, labels=[0, 1]).ravel()
    fpr, tpr, _ = roc_curve(truth, probabilities)
    top_count = max(1, int(len(truth) * 0.10))
    top_positions = np.argsort(-probabilities)[:top_count]
    metrics = {
        "accuracy": float(accuracy_score(truth, prediction)),
        "precision": float(precision_score(truth, prediction, zero_division=0)),
        "recall": float(recall_score(truth, prediction, zero_division=0)),
        "f1": float(f1_score(truth, prediction, zero_division=0)),
        "roc_auc": float(roc_auc_score(truth, probabilities)),
        "average_precision": float(average_precision_score(truth, probabilities)),
        "ks": float(np.max(tpr - fpr)),
        "recall_at_top_10_percent": float(truth[top_positions].sum() / truth.sum()),
        "true_negatives": int(tn), "false_positives": int(fp),
        "false_negatives": int(fn), "true_positives": int(tp),
    }
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S_%fZ") + "_" + uuid.uuid4().hex[:6]
    run_folder = root / "artifacts/experiments" / family / run_id
    run_folder.mkdir(parents=True, exist_ok=False)
    joblib.dump(model, run_folder / "model.joblib", compress=3)
    reloaded = joblib.load(run_folder / "model.joblib")
    np.testing.assert_allclose(
        reloaded.predict_proba(X_valid[sample_positions])[:, positive_column],
        probabilities[sample_positions], rtol=1e-6, atol=1e-7,
    )
    pd.DataFrame({"SK_ID_CURR": ids, "TARGET": truth,
                  "probability": probabilities, "prediction": prediction}).to_csv(
        run_folder / "validation_predictions.csv", index=False)
    parameters = model.get_params(deep=True)
    (run_folder / "parameters.json").write_text(
        json.dumps(parameters, indent=2, default=_json_value), encoding="utf-8")
    (run_folder / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    shutil.copyfile(manifest_path, run_folder / "feature_manifest.json")
    preprocessing_path = root / "artifacts/preprocessors/combined/preprocessor.joblib"
    shutil.copyfile(preprocessing_path, run_folder / "preprocessor.joblib")
    for extra_name, table in (extras or {}).items():
        if Path(extra_name).name != extra_name or not extra_name.endswith(".csv"):
            raise ValueError("Extra results need a plain .csv filename")
        table.to_csv(run_folder / extra_name, index=False)
    versions = {}
    for package in ["numpy", "pandas", "scipy", "scikit-learn", "joblib", "lightgbm"]:
        try:
            versions[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            pass
    inputs = {}
    for filename in ["X_train.npy", "X_valid.npy", "train_labels_ids.csv", "valid_labels_ids.csv"]:
        path = root / "data/processed/combined" / filename
        inputs[filename] = {"size_bytes": path.stat().st_size, "mtime_ns": path.stat().st_mtime_ns}
        if filename.endswith(".csv"):
            inputs[filename]["sha256"] = _sha(path)
    record = {
        "run_id": run_id, "family": family, "name": name, "status": "fitted_and_verified",
        "created_utc": datetime.now(timezone.utc).isoformat(), "threshold": float(threshold),
        "threshold_source": threshold_source, "validation_rows": len(truth),
        "prepared_features": X_valid.shape[1], "metrics": metrics, "versions": versions,
        "input_files": inputs, "feature_manifest_sha256": _sha(manifest_path),
        "preprocessor_sha256": _sha(preprocessing_path),
        "model_input": "Prepared combined features in feature_manifest.json order",
        "notes": "A saved experiment, not automatic selection of a final lending model. Test was not evaluated.",
    }
    # Write the completion marker last; the comparison ignores incomplete folders.
    (run_folder / "run.json").write_text(json.dumps(record, indent=2), encoding="utf-8")
    summary = {key: record[key] for key in ["run_id", "created_utc", "family", "name", "threshold"]}
    summary.update(metrics)
    summary["run_folder"] = str(run_folder.relative_to(root))
    index_path = root / "artifacts/experiments/results.csv"
    with index_path.open("a", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(summary))
        if handle.tell() == 0:
            writer.writeheader()
        writer.writerow(summary)
    print("Saved experiment:", run_folder)
    return run_folder


def compare_experiments(project_root):
    """Read completed runs, without selecting a winner or changing files."""
    root = Path(project_root)
    rows = []
    for path in (root / "artifacts/experiments").glob("*/*/run.json"):
        record = json.loads(path.read_text(encoding="utf-8"))
        rows.append({"run_id": record["run_id"], "family": record["family"],
                     "name": record["name"], "threshold": record["threshold"],
                     **record["metrics"]})
    return pd.DataFrame(rows).sort_values("run_id") if rows else pd.DataFrame()

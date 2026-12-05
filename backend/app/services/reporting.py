"""Read dataset/model KPIs from actual files, not hardcoded dashboard numbers."""

import csv

import pandas as pd
import pyarrow.parquet as parquet

from backend.app.services.model_loader import PROJECT_ROOT


def load_dataset_summary(bundle):
    folder = bundle["feature_path"].parent
    train = pd.read_parquet(folder / "application_train_with_history.parquet", columns=["TARGET"])
    test = parquet.ParquetFile(folder / "application_test_with_history.parquet")
    return {
        "labeled_applications": len(train),
        "unlabeled_applications": test.metadata.num_rows,
        "positive_outcomes": int(train["TARGET"].sum()),
        "positive_rate": float(train["TARGET"].mean()),
        "feature_count": len(bundle["features"]),
    }


def experiment_results():
    with (PROJECT_ROOT / "artifacts/experiments/results.csv").open(newline="", encoding="utf-8-sig") as handle:
        rows = list(csv.DictReader(handle))
    names = ["accuracy", "precision", "recall", "f1", "roc_auc", "average_precision", "ks", "recall_at_top_10_percent",
             "true_negatives", "false_positives", "false_negatives", "true_positives"]
    results = [{
        "run_id": row["run_id"], "name": row["name"], "family": row["family"],
        "threshold": float(row["threshold"]),
        "metrics": {name: float(row[name]) for name in names},
    } for row in rows]
    return sorted(results, key=lambda row: row["metrics"]["average_precision"], reverse=True)

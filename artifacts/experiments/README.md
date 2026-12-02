# Saved experiments

Each evaluation in a model notebook saves a new run under:

`artifacts/experiments/<model_family>/<unique_run_id>/`

Each completed run contains:

- `model.joblib`: fitted prediction model, including any model pipeline scaler.
- `preprocessor.joblib`: snapshot of the combined application/history preprocessor.
- `feature_manifest.json`: ordered input and prepared feature names.
- `parameters.json`: exact model settings.
- `metrics.json`: validation accuracy, precision, recall, F1, ROC-AUC, average precision, KS, top-10% recall and confusion counts.
- `validation_predictions.csv`: application ID, correct TARGET, score and predicted label.
- `run.json`: threshold, threshold source, versions, data identity and completion record.
- Tuning/OOF CSVs when the notebook has those results.

`results.csv` appends a summary for each new fitted run. Old run folders are not overwritten. The shared helper is `models/experiment_tracking.py`.

`historical_results.csv` and `.json` preserve previously reported scores. These are explicitly **metrics only**: old model weights cannot be recovered from printed results. Original notebooks were copied into `historical/` before tracking was added. Fresh fits may differ slightly across package versions or platforms; they are new runs, not replacements for old results.

## Use a saved model

```python
import json
import joblib
import numpy as np

run_folder = project_root / "artifacts/experiments/random_forest/PASTE_RUN_ID"
run = json.loads((run_folder / "run.json").read_text())
model = joblib.load(run_folder / "model.joblib")
X_valid = np.load(project_root / "data/processed/combined/X_valid.npy", mmap_mode="r")
positive_column = list(model.classes_).index(1)
probabilities = model.predict_proba(X_valid)[:, positive_column]
predictions = (probabilities >= run["threshold"]).astype(int)
```

The model expects the **660 prepared combined features in the saved order**, not a raw applicant CSV. The stored threshold is separate from the estimator: calling `model.predict()` normally uses its default decision rule instead.

## Save after changing a setting

Run the model-definition, training, prediction and evaluation cells again. The following saving cell captures that fitted experiment. Saving cannot detect code merely typed but never executed. Changing a threshold requires rerunning its predictions/evaluation and saving cell too. Snapshot directories do not automatically update when code is edited.

For Random Forest, the notebook also fits and saves the unweighted and `balanced_subsample` comparisons. Logistic Regression and LightGBM save their baseline, weighted, tuned and threshold-adjusted configurations. They use the existing training procedures; logging does not fix the previously discussed cross-validation preprocessing limitations.

No test performance is reported because test targets are unknown. Do not select a final model solely because it has the largest accuracy. Compare average precision, ROC-AUC and precision/recall trade-offs on the same validation population.

Generated contents are ignored by Git. This README and the model notebook/helper code are versioned. Recreate local artifacts by running the notebooks in order after preparing the combined data and installing `requirements.txt`.

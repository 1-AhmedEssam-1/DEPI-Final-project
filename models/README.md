# Credit Default Prediction: Logistic Regression vs LightGBM

## Saving new experiments

The three model notebooks now call the shared `experiment_tracking.py` helper after each evaluation. Random Forest is in `random_forest.ipynb` and includes the recorded class-weight comparisons. Run model definition, fitting, predictions, evaluation and saving cells after changing a setting.

New runs are saved to unique folders in `artifacts/experiments/`; old runs are preserved. Each notebook ends with a cross-model comparison of saved fitted runs. See [the experiment guide](../artifacts/experiments/README.md) for file meanings and loading a saved model with its selected threshold.

Previously printed scores are stored separately as historical metrics, with notebook snapshots. Freshly fitted results are not silently substituted for old scores. The written comparisons below describe earlier saved outputs; use the new run log for current comparisons.

Two models predict whether a loan applicant defaults (`TARGET = 1`). Both are trained and evaluated on the same data and compared at the end.

## The data

| Item | Value |
|---|---|
| Training set | 246,008 rows x 660 features |
| Validation set | 61,503 rows x 660 features |
| Default rate | about 8.07% (4,965 defaulters in the validation set) |
| Missing values | 0 |

Only 8% of applicants default, so a model that predicts "no default" for everyone is 92% accurate and useless. Models are therefore judged on ROC-AUC, PR-AUC, KS and recall@top10% (which measure ranking quality) and on precision, recall and F1 at a chosen threshold. Accuracy is misleading here.

---

## Model 1: Logistic Regression

A linear model. It takes a weighted sum of the features and converts it to a default probability with a sigmoid function. Each feature has one coefficient, so it cannot capture non-linear effects or feature interactions on its own. Features are standardized first (`StandardScaler`).

### Step 1: Baseline

Default Logistic Regression.

| Accuracy | Precision | Recall | F1 | ROC-AUC | PR-AUC | KS | Recall@top10% |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.9199 | 0.5512 | 0.0401 | 0.0747 | 0.7766 | 0.2716 | 0.4190 | 0.3662 |

Confusion matrix: `[[56376, 162], [4766, 199]]`. The model catches only 199 of 4,965 defaulters. The high accuracy is misleading.

### Step 2: Balanced class weights

`class_weight="balanced"` gives the rare class more importance.

| Accuracy | Precision | Recall | F1 | ROC-AUC | PR-AUC | KS | Recall@top10% |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.7136 | 0.1770 | 0.6977 | 0.2823 | 0.7757 | 0.2667 | 0.4163 | 0.3617 |

Confusion matrix: `[[40427, 16111], [1501, 3464]]`. Recall rises from 4% to 70%, but 16,111 good customers are wrongly flagged. The ranking metrics did not improve and are slightly worse. Class weights only move the decision point.

### Step 3: Hyperparameter tuning

`RandomizedSearchCV` over the regularization strength `C`: 4 iterations, 3-fold stratified CV, scored on PR-AUC, no class weights.

- Best `C` = 0.0133
- Best CV PR-AUC = 0.2564
- Validation result at threshold 0.5: ROC-AUC 0.7766, PR-AUC 0.2713, recall 0.0399, F1 0.0745

Tuning changed nothing. The default settings were already on the plateau.

### Step 4: Threshold tuning (final model)

The threshold was chosen on out-of-fold predictions from the training set, not on the validation set. The F1-optimal threshold is **0.1495**.

- Out-of-fold result: precision 0.252, recall 0.452, F1 0.324

Final validation result:

| Threshold | Accuracy | Precision | Recall | F1 | ROC-AUC | PR-AUC | KS | Recall@top10% |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.1495 | 0.8499 | 0.2579 | 0.4576 | 0.3299 | 0.7766 | 0.2713 | 0.4186 | 0.3668 |

Confusion matrix: `[[50001, 6537], [2693, 2272]]`. It catches 2,272 defaulters and wrongly flags 6,537 good customers.

---

## Model 2: LightGBM

A gradient-boosted decision tree model. It builds many small trees in sequence, and each new tree corrects the errors of the previous ones. It captures non-linear effects and feature interactions automatically and needs no feature scaling.

### Step 1: Baseline

100 trees, learning rate 0.1.

| Accuracy | Precision | Recall | F1 |
|---:|---:|---:|---:|
| 0.92 | 0.58 | 0.04 | 0.08 |

Same problem as logistic regression: it almost never predicts a default at threshold 0.5. Its ranking metrics were not recorded.

### Step 2: Class weights (`scale_pos_weight` = 11.39)

| Accuracy | Precision | Recall | F1 | ROC-AUC | PR-AUC | KS | Recall@top10% |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.7238 | 0.1844 | 0.7076 | 0.2926 | 0.7847 | 0.2875 | 0.4334 | 0.3809 |

Recall jumps to 71% with many false positives. Even this untuned model already beats logistic regression on every ranking metric.

### Step 3: Hyperparameter search with early stopping

- 15 random candidates, learning rate 0.05, up to 2000 trees with early stopping (patience 100).
- Search data: a 120,000-row subsample split into 96,000 for fitting and 24,000 for early stopping. The validation set was never used.
- No class weights (the threshold handles imbalance). `subsample_freq=1` is set so row subsampling actually works.
- All 15 candidates scored between 0.250 and 0.260 PR-AUC on the early-stopping set, so the hyperparameters made little difference.

Best parameters (early-stopping PR-AUC 0.2604):

| Parameter | Value |
|---|---:|
| `num_leaves` | 17 |
| `min_child_samples` | 119 |
| `colsample_bytree` | 0.53 |
| `subsample` | 0.93 |
| `reg_lambda` | 38.7 |
| `reg_alpha` | 0.0012 |
| `min_split_gain` | 0.043 |
| `learning_rate` | 0.05 |
| trees | 544 |

The best model is small and heavily regularized, which suits noisy data with many features. It was refit on the full training set with 544 trees.

### Step 4: Threshold tuning

As with logistic regression, the threshold was chosen on out-of-fold training predictions (3-fold). The F1-optimal threshold is **0.1733**.

- Out-of-fold result: precision 0.284, recall 0.412, F1 0.336
- Out-of-fold ROC-AUC 0.786, PR-AUC 0.278

### Step 5: Final evaluation (final model)

| Threshold | Accuracy | Precision | Recall | F1 |
|---:|---:|---:|---:|---:|
| 0.1733 | 0.871 | 0.295 | 0.433 | 0.351 |

Confusion matrix: `[[51411, 5127], [2817, 2148]]`. It catches 2,148 defaulters and wrongly flags 5,127 good customers.

These values are calculated from the confusion matrix. The tuned model's validation ROC-AUC, PR-AUC, KS and recall@top10% were not printed in the notebook.

---

## Comparison

Both final models use a threshold chosen on out-of-fold training predictions and are scored once on the validation set.

### Decision quality at the chosen threshold

| | Logistic Regression | LightGBM |
|---|---:|---:|
| Threshold | 0.1495 | 0.1733 |
| Accuracy | 0.850 | 0.871 |
| Precision | 0.258 | 0.295 |
| Recall | 0.458 | 0.433 |
| F1 | 0.330 | 0.351 |
| Applicants flagged as risky | 8,809 | 7,275 |
| Defaulters caught | 2,272 | 2,148 |
| Good customers wrongly rejected | 6,537 | 5,127 |

Logistic Regression catches 124 more defaulters, but wrongly rejects 1,410 more good customers to do it. That is about 11 extra false rejections for each extra defaulter caught.

### Ranking quality (threshold-free)

LightGBM figures are from the Step 2 model, since the tuned model's were not printed.

| | Logistic Regression | LightGBM |
|---|---:|---:|
| ROC-AUC | 0.7766 | 0.7847 |
| PR-AUC | 0.2716 | 0.2875 |
| KS | 0.419 | 0.433 |
| Recall@top10% | 0.366 | 0.381 |

### Conclusion

**LightGBM is the best model.** It has higher precision, higher F1, fewer false rejections, and better ranking metrics. The improvement is modest (about 1 ROC-AUC point), because a linear model and a tuned tree model land close together on these features. Logistic Regression remains a useful, easy-to-explain baseline.

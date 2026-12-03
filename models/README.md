# Alternative Credit Scoring: Modeling Journey and Results

This folder documents the experiments used to predict Home Credit `TARGET=1` (the dataset's repayment-difficulty outcome). `TARGET=0` means the applicant does not meet that recorded positive-outcome definition; it is not a guarantee of repayment.

Results snapshot: **35 saved experiment entries**, checked on **4 December 2026**. All reported scores below are from the same development validation population: **61,503 applicants, including 4,965 positives**. Training contains **246,008 applicants**. Kaggle application-test outcomes are unavailable, so these are not Kaggle test scores.

==========================

## 1. Our modeling journey

1. **Started with application and historical features.** We cleaned and engineered the application data, summarized historical sources to applicant-level features, joined them, and saved one stratified 80/20 training/validation split. The original prepared arrays contain 660 numeric model inputs derived from 530 named features. IDs and TARGET are excluded from model inputs.

2. **Built Logistic Regression as a simple baseline.** A linear classifier gave an understandable reference. At its default 0.5 threshold, it detected very few positives despite high accuracy. We tried balanced class weights, searched regularization strength C, and selected a threshold using training out-of-fold predictions.

3. **Tried LightGBM.** Gradient-boosted trees can learn nonlinear relationships and feature interactions. We compared a baseline and positive-class weighting, searched 15 configurations on a training-only subsample with early stopping, refitted the selected model, and selected an OOF threshold. The original tuned LightGBM remains the highest-F1 saved operating point.

4. **Investigated Random Forest.** We compared unweighted, balanced and balanced_subsample settings, and leaf sizes of 50 and 100. Training-versus-validation diagnostics exposed a generalization gap. Increasing leaf size reduced that gap but did not improve validation ranking. There is no SMOTE in these experiments.

5. **Made cross-validation preprocessing fold-safe.** The older models use arrays whose imputers/encoders were fitted on the whole training partition before internal CV. That lets an internal held-out fold influence preprocessing statistics; it is not the same as fitting preprocessing on external validation or Kaggle test. The separate Random Forest CV and later boosting workflows start from unencoded tables and learn preprocessing inside each fold.

6. **Tested fold-safe LightGBM and native numeric missing values.** We used three stratified folds and six explicit configurations. Numeric NaNs are passed to LightGBM; text missing values are labeled and one-hot encoded within each fold. AP selects the configuration. This avoids assuming that every model needs median filling or scaling. Only the native-missing CV strategy has a completed matched run here; do not claim a completed native-versus-median CV experiment.

7. **Separated class weighting from threshold changes.** A controlled LightGBM baseline experiment compared seven positive-class weights: 1, 2, 3, 5, 7, 9 and approximately 11.39. Every weight has training OOF threshold selection. Weight 7 has the highest mean training CV AP among these candidates, but weighting does not automatically improve ranking. Changing only a threshold changes precision/recall, not AP or ROC-AUC.

8. **Added XGBoost and CatBoost.** Each notebook compares six targeted configurations with three-fold training CV. XGBoost uses fold-fitted categorical encoding and native numeric missing values. CatBoost receives numeric NaNs and string categories and learns categorical handling inside training folds. The selected candidate for each completed run was F, the deeper weighted configuration.

9. **Created blending v1.** We averaged saved probabilities for LightGBM + XGBoost, then LightGBM + XGBoost + CatBoost. These were the original models. We aligned applicants by ID, selected thresholds from training OOF scores, and selected the recipe by OOF AP. The three-model recipe improved ranking slightly; highly correlated model predictions limited the gain.

10. **Analyzed mistakes before adding more models.** Training OOF error analysis compared correct positives, missed positives, false alarms and correct negatives. It showed that many missed positives have higher external scores and less obviously adverse recorded history. These descriptive patterns do not establish causes or justify deleting difficult applicants.

11. **Found excluded historical records.** The original POS, installment and credit-card notebooks dropped the source applicant ID and recovered it only through previous_application. Contracts absent from that mapping were excluded from applicant summaries even though the historical CSV already contained consistent SK_ID_CURR values. No raw CSV rows had been deleted. The exclusion affected 3.41% of POS rows, 9.19% of installment rows and 28.20% of credit-card rows. Four installment summary formulas independently matched the saved data for every labeled applicant; a separate bureau unknown-sum issue affected just two source applicants.

12. **Added seven installment-history candidates.** We built features for the last 180 days and preceding 180 days: timed-entry count, late-entry rate and maximum delay for each window, plus the change in late-entry rate. They describe observed payment entries, including possible partial payments, not necessarily distinct installments. Unobserved-window rates remain missing. Notebook 10 tested these on original history; it did not demonstrate a consistent CV improvement.

13. **Recovered historical rows in a separate data version.** The recovery notebooks validate source contract/applicant IDs and expand each source mapping using the union of previous_application contracts and directly identified historical contracts. Union count names and coverage denominators were updated. Existing duplicate, timing, eligibility, missingness and conservation checks were retained. Notebook 11 tests recovered history alone; its gain was small, so the exclusion was not proven to be the main cause of prediction errors.

14. **Prepared a shared v2 dataset.** Notebook 13 joins the recovered train/test tables with the seven features. All three v2 models now use the same 537 named input features. Train has 307,511 rows and 539 columns including ID/TARGET; test has 48,744 rows and 538 columns including ID. The original split IDs remain unchanged.

15. **Retrained all three boosting models as v2.** Notebooks 14, 15 and 16 train NEW LightGBM, XGBoost and CatBoost models on recovered history PLUS all seven additions, using fold-safe three-fold CV and training OOF threshold selection. These are new runs, not old estimators renamed as v2. Metrics and source data fingerprints are saved separately.

16. **Blended the NEW v2 models.** Notebook 12 requires all three completed v2 source runs, checks matching data hashes and ordered input features, and compares two fixed equal-weight recipes. There is no fallback to original models. The three-model v2 recipe is selected by training OOF AP and has the highest observed validation AP and ROC-AUC in the current index. Its advantage over v1 is small; it is not the highest-F1 operating point.

17. **Preserved experiments and their provenance.** Models, thresholds, feature/input contracts, predictions, versions and metrics are retained in separate run folders. The two earlier LightGBM controlled trials were explicitly registered in results.csv; their missing accuracy/KS/top-10% metrics were recomputed from saved predictions without retraining. Old experiments remain available for comparison.

### What the seven additional features mean

| Feature suffix (prefix: `diag_installments_`) | Meaning |
| --- | --- |
| `recent_180d_timed_entries` | Entries with known delay and payment date in [-180, 0]. |
| `recent_180d_late_entry_rate` | Late entries / timed entries in that window. |
| `recent_180d_delay_max` | Maximum payment-entry delay in that window; a negative value can mean all observed payments were early. |
| `previous_180d_timed_entries` | Timed entries with payment date in [-360, -180). |
| `previous_180d_late_entry_rate` | Late-entry fraction in the preceding window. |
| `previous_180d_delay_max` | Maximum delay in the preceding window. |
| `late_entry_rate_change` | Recent late-entry rate minus preceding-window rate; missing if either rate is unavailable. |

Candidate features use the historical source's direct applicant IDs, including previously excluded contracts. Consequently the notebook-10 experiment tests recent-window summaries and some recovered source information together; it does not isolate those two mechanisms. Only the separate recovery version rebuilds the full existing feature families.

==========================

## 2. Ranking, selection criteria and current decision

### Why average precision is primary, with ROC-AUC alongside it

- **Average precision (AP):** summarizes precision-recall performance across score thresholds. We use it for most training CV configuration choices because positive cases are rare (about 8.07%). It is not accuracy or the precision at one threshold. Its random-ranking reference is approximately 0.0807 here. The older notebooks label sklearn average_precision_score as pr_auc; this README uses the more precise name AP, not trapezoidal PR-AUC.
- **ROC-AUC:** measures ranking across positive/negative pairs. We report it to describe discrimination, but do not select models only because their ROC-AUC is higher. With many negatives, it can look respectable while the positive flags still have low precision.
- **Precision, recall and F1:** describe decisions at the saved threshold. Thresholds are selected using training OOF predictions, generally to maximize F1. We do not select a new threshold from the validation table. F1 gives precision and recall equal emphasis; it does not express the financial costs of missed positives and false alarms.
- **Accuracy:** a model predicting zero for everyone scores about 91.93%, while catching no positives. High accuracy by itself is not our objective.
- **KS and recall at the top 10%:** provide additional ranking summaries. KS is max(TPR - FPR); top-10% recall is the fraction of positives found among the highest-scoring 10% of applicants.
- **Operational choice:** use false-alarm costs or a fixed review capacity when deciding what score should trigger review. A positive flag is not automatically a loan rejection.

### Top 10 distinct score-producing experiments, ordered by validation AP

This is a descriptive leaderboard on the already-used development validation set. For the same family with identical AP and ROC-AUC at different thresholds, show the OOF-threshold version once; the threshold-0.5 version is still listed in the file-level results below. Thus the original tuned LightGBM is not counted twice. Percentages refer to class 1. All metrics in a row belong to that exact operating point; maxima from different configurations are not mixed.

| Rank | Experiment | AP | ROC-AUC | Precision | Recall | F1 | Results row |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Blend v2: LGBM + XGB + CatBoost | 0.29689 | 0.79057 | 27.26% | 47.96% | 34.76% | 35 |
| 2 | Blend v1: LGBM + XGB + CatBoost | 0.29611 | 0.79043 | 28.20% | 45.48% | 34.82% | 28 |
| 3 | Blend v2: LGBM + XGB | 0.29605 | 0.79002 | 28.33% | 45.28% | 34.86% | 34 |
| 4 | LGBM tuned: OOF threshold | 0.29604 | 0.78849 | 29.53% | 43.26% | 35.10% | 11 |
| 5 | Blend v1: LGBM + XGB | 0.29560 | 0.79020 | 27.06% | 47.31% | 34.43% | 27 |
| 6 | LGBM: original history + seven features | 0.29553 | 0.78949 | 28.17% | 45.30% | 34.74% | 29 |
| 7 | LGBM v2: recovered history + seven features | 0.29499 | 0.79003 | 27.87% | 46.20% | 34.77% | 31 |
| 8 | LGBM: recovered history only | 0.29439 | 0.79013 | 28.84% | 43.83% | 34.79% | 30 |
| 9 | LGBM: fold-safe CV, native numeric missing values | 0.29377 | 0.78960 | 27.93% | 45.94% | 34.74% | 16 |
| 10 | XGBoost CV: F: deeper weighted + OOF threshold | 0.29358 | 0.78887 | 27.40% | 45.66% | 34.25% | 25 |

### Current conclusions

- **Highest observed AP and ROC-AUC:** three-model blend v2 - AP **0.29689**, ROC-AUC **0.79057**. At threshold **0.274384**, it catches **2,381 / 4,965** positives, misses **2,584**, and produces **6,353** false alarms. Precision **27.26%**, recall **47.96%**, F1 **34.76%**. It is the selected v2 recipe based on training OOF AP, rather than a threshold selected on validation.
- **Highest saved F1 across all 35 entries:** original tuned LightGBM + OOF threshold - **35.10%**. It catches **2,148** positives with **5,127** false alarms.
- **Highest saved recall:** original positively weighted LightGBM at 0.5 - **70.76%**, with **15,537** false alarms. This illustrates why maximizing recall alone is not sufficient.
- **Highest saved precision:** original tuned LightGBM at 0.5 - **60.25%**, but recall is only **4.91%**. This is not the same operating point as its best-F1 result.
- **Highest saved top-10% recall:** original native-CV LightGBM - **38.85%**. The winner depends on the evaluation objective.
- **Current risk-ranking candidate:** three-model blend v2. **Simpler reference:** LightGBM v2. Retain both rather than claim the blend wins every measure.

The v2 three-model blend increases AP over v1 from **0.29611 to 0.29689**. At their respective OOF thresholds, it catches **123 more positives** and generates **605 more false alarms**. These thresholds flag different numbers of applicants. The observed gain is small; no significance or production-readiness claim is established.

### Limits of these comparisons

All experiments share applicant groups, but search spaces, model budgets and some early CV preprocessing procedures differ. Configuration selection and OOF threshold selection reuse training data, so these OOF scores are not nested-CV final estimates. Validation has been inspected repeatedly and is development data, not an untouched final test. Scores, particularly class-weighted scores and blends, have not been calibrated as real-world repayment probabilities. Recovered history made the dataset more complete, but did not create a large measured performance jump. Test targets are not available locally.

==========================

## 3. File guide, artifact locations and every indexed result

Paths are relative to the project root. `<run_id>`, `<trial_id>` and `<report_id>` represent unique timestamped folders. Re-running a saving cell creates a new result; it does not replace the previous fitted experiment. The numbers below are the current snapshot, not automatically updated when a notebook is run later.

**Master index:** [artifacts/experiments/results.csv](../artifacts/experiments/results.csv). Each row records run ID, creation time, family, descriptive name, selected threshold, accuracy, precision, recall, F1, ROC-AUC, AP, KS, top-10% recall, TN/FP/FN/TP and the actual artifact folder. Data preparation and diagnostic files do not create model-score rows.

Metric tables show all index metrics in two parts. P/R/F1/accuracy and top-10% recall are percentages; AP/ROC-AUC/KS are decimals. TP = positive caught, FP = false alarm, FN = positive missed, TN = correct negative. **Row** is the 1-based data-row position in the current CSV, excluding its header; use the saved run ID for a permanent reference.

### [01_logistic_reqression.ipynb](01_logistic_reqression.ipynb)

Fits baseline/balanced Logistic Regression, searches four C values with three-fold CV, generates training OOF scores, selects a threshold and evaluates validation. Uses the original prepared arrays; its extra scaler does not remove the earlier imputer/encoder CV limitation.

**Output:** `artifacts/experiments/logistic_regression/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | LR baseline | 0.500000 | 91.99% | 0.27155 | 0.77655 | 55.43% | 4.01% | 7.48% |
| 5 | LR balanced | 0.500000 | 71.35% | 0.26667 | 0.77573 | 17.70% | 69.81% | 28.24% |
| 6 | LR tuned: threshold 0.5 | 0.500000 | 92.00% | 0.27128 | 0.77654 | 56.18% | 4.03% | 7.52% |
| 7 | LR tuned: OOF threshold | 0.148962 | 84.95% | 0.27128 | 0.77654 | 25.79% | 46.06% | 33.07% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | 0.41901 | 36.60% | 199 | 160 | 4766 | 56378 |
| 5 | 0.41609 | 36.15% | 3466 | 16119 | 1499 | 40419 |
| 6 | 0.41824 | 36.68% | 200 | 156 | 4765 | 56382 |
| 7 | 0.41824 | 36.68% | 2287 | 6580 | 2678 | 49958 |

**Exact saved runs:**

- Row 4: [`20261202T141249_503887Z_1cb395`](<../artifacts/experiments/logistic_regression/20261202T141249_503887Z_1cb395/>).
- Row 5: [`20261202T141309_877043Z_250bb1`](<../artifacts/experiments/logistic_regression/20261202T141309_877043Z_250bb1/>).
- Row 6: [`20261202T141442_368709Z_4da879`](<../artifacts/experiments/logistic_regression/20261202T141442_368709Z_4da879/>).
- Row 7: [`20261202T141442_778024Z_66d7a8`](<../artifacts/experiments/logistic_regression/20261202T141442_778024Z_66d7a8/>).

### [02_light_gbm.ipynb](02_light_gbm.ipynb)

Fits baseline/weighted LightGBM, searches 15 training-subsample candidates with early stopping, refits the chosen model and selects an OOF threshold. Saves fixed-0.5 and OOF-threshold versions of the same tuned scores.

**Output:** `artifacts/experiments/lightgbm/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 8 | LGBM baseline | 0.500000 | 92.02% | 0.28430 | 0.78422 | 58.01% | 4.23% | 7.88% |
| 9 | LGBM positive-class weighting | 0.500000 | 72.38% | 0.28749 | 0.78469 | 18.44% | 70.76% | 29.26% |
| 10 | LGBM tuned: threshold 0.5 | 0.500000 | 92.06% | 0.29604 | 0.78849 | 60.25% | 4.91% | 9.09% |
| 11 | LGBM tuned: OOF threshold | 0.173346 | 87.08% | 0.29604 | 0.78849 | 29.53% | 43.26% | 35.10% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 8 | 0.43277 | 37.60% | 210 | 152 | 4755 | 56386 |
| 9 | 0.43342 | 38.09% | 3513 | 15537 | 1452 | 41001 |
| 10 | 0.43858 | 38.75% | 244 | 161 | 4721 | 56377 |
| 11 | 0.43858 | 38.75% | 2148 | 5127 | 2817 | 51411 |

**Exact saved runs:**

- Row 8: [`20261202T141504_109469Z_f00d01`](<../artifacts/experiments/lightgbm/20261202T141504_109469Z_f00d01/>).
- Row 9: [`20261202T141521_481553Z_1cddfa`](<../artifacts/experiments/lightgbm/20261202T141521_481553Z_1cddfa/>).
- Row 10: [`20261202T142236_936523Z_af09bd`](<../artifacts/experiments/lightgbm/20261202T142236_936523Z_af09bd/>).
- Row 11: [`20261202T142238_256928Z_75da61`](<../artifacts/experiments/lightgbm/20261202T142238_256928Z_75da61/>).

### [random_forest.ipynb](random_forest.ipynb)

Compares original Random Forest class weights and leaf sizes, diagnoses training/validation gaps, then runs a separate fold-safe four-candidate, three-fold search with OOF threshold selection.

**Output:** `artifacts/experiments/random_forest/<run_id>/`; `artifacts/experiments/random_forest/diagnostics/<report_id>/`; `artifacts/experiments/random_forest_cv/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | RF balanced; leaf 50 | 0.500000 | 73.82% | 0.23389 | 0.75895 | 18.18% | 64.05% | 28.32% |
| 2 | RF unweighted; leaf 50 | 0.500000 | 91.93% | 0.23501 | 0.75679 | 0.00% | 0.00% | 0.00% |
| 3 | RF balanced_subsample; leaf 50 | 0.500000 | 78.52% | 0.23315 | 0.75724 | 19.95% | 55.15% | 29.30% |
| 12 | RF balanced; leaf 100 | 0.500000 | 72.40% | 0.22965 | 0.75781 | 17.61% | 65.76% | 27.78% |
| 13 | RF unweighted; leaf 100 | 0.500000 | 91.93% | 0.23269 | 0.75632 | 0.00% | 0.00% | 0.00% |
| 14 | RF balanced_subsample; leaf 100 | 0.500000 | 76.50% | 0.23311 | 0.75821 | 19.17% | 59.42% | 28.99% |
| 15 | RF: fold-safe CV + OOF threshold | 0.148412 | 85.44% | 0.24890 | 0.76070 | 25.47% | 41.73% | 31.64% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 0.39595 | 32.83% | 3180 | 14316 | 1785 | 42222 |
| 2 | 0.39276 | 33.07% | 0 | 0 | 4965 | 56538 |
| 3 | 0.39058 | 32.77% | 2738 | 10986 | 2227 | 45552 |
| 12 | 0.39766 | 32.33% | 3265 | 15273 | 1700 | 41265 |
| 13 | 0.39454 | 33.29% | 0 | 0 | 4965 | 56538 |
| 14 | 0.39608 | 32.61% | 2950 | 12438 | 2015 | 44100 |
| 15 | 0.39601 | 34.96% | 2072 | 6062 | 2893 | 50476 |

**Exact saved runs:**

- Row 1: [`20261202T141005_497654Z_6c1db2`](<../artifacts/experiments/random_forest/20261202T141005_497654Z_6c1db2/>).
- Row 2: [`20261202T141115_621228Z_838b5b`](<../artifacts/experiments/random_forest/20261202T141115_621228Z_838b5b/>).
- Row 3: [`20261202T141223_048353Z_02d64d`](<../artifacts/experiments/random_forest/20261202T141223_048353Z_02d64d/>).
- Row 12: [`20261202T145800_892741Z_f3f83c`](<../artifacts/experiments/random_forest/20261202T145800_892741Z_f3f83c/>).
- Row 13: [`20261202T145908_091574Z_0cd4a8`](<../artifacts/experiments/random_forest/20261202T145908_091574Z_0cd4a8/>).
- Row 14: [`20261202T150012_509238Z_a78b62`](<../artifacts/experiments/random_forest/20261202T150012_509238Z_a78b62/>).
- Row 15: [`20261202T173111_071610Z_dd7fd3`](<../artifacts/experiments/random_forest_cv/20261202T173111_071610Z_dd7fd3/>).

### [03_lightgbm_cv_native.ipynb](03_lightgbm_cv_native.ipynb)

Runs six LightGBM configurations with fold-safe three-fold CV, numeric NaN passthrough, fold-fitted text preparation and OOF threshold selection; saves feature importance and training/validation diagnostics.

**Output:** `artifacts/experiments/lightgbm_cv_native/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 16 | LGBM: fold-safe CV, native numeric missing values | 0.159573 | 86.07% | 0.29377 | 0.78960 | 27.93% | 45.94% | 34.74% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 16 | 0.43973 | 38.85% | 2281 | 5885 | 2684 | 50653 |

**Exact saved runs:**

- Row 16: [`20261202T210551_160964Z_279739`](<../artifacts/experiments/lightgbm_cv_native/20261202T210551_160964Z_279739/>).

### [04_lightgbm_weight_threshold.ipynb](04_lightgbm_weight_threshold.ipynb)

Tests seven positive-class weights with the same baseline settings. Learns median filling, scaling and one-hot encoding inside folds; selects a separate OOF threshold per weight. Saves seven tuned-threshold runs plus the unweighted fixed-0.5 run.

**Output:** `artifacts/experiments/lightgbm_weight_threshold/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 17 | LGBM baseline: weight 1 + fixed 0.5 | 0.500000 | 92.02% | 0.28430 | 0.78422 | 58.01% | 4.23% | 7.88% |
| 18 | LGBM baseline: weight 1 + training OOF threshold | 0.156014 | 85.96% | 0.28430 | 0.78422 | 27.44% | 44.91% | 34.06% |
| 19 | LGBM baseline: weight 2 + training OOF threshold | 0.275711 | 86.26% | 0.28701 | 0.78387 | 27.96% | 44.53% | 34.35% |
| 20 | LGBM baseline: weight 3 + training OOF threshold | 0.349473 | 85.52% | 0.28563 | 0.78436 | 26.91% | 46.24% | 34.02% |
| 21 | LGBM baseline: weight 5 + training OOF threshold | 0.483434 | 86.14% | 0.28712 | 0.78465 | 27.86% | 45.12% | 34.45% |
| 22 | LGBM baseline: weight 7 + training OOF threshold | 0.541098 | 84.78% | 0.28610 | 0.78494 | 26.32% | 49.20% | 34.30% |
| 23 | LGBM baseline: weight 9 + training OOF threshold | 0.630090 | 86.38% | 0.28575 | 0.78454 | 28.07% | 43.95% | 34.26% |
| 24 | LGBM baseline: weight 11.39 + training OOF threshold | 0.675149 | 85.94% | 0.28749 | 0.78469 | 27.39% | 44.93% | 34.04% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 17 | 0.43277 | 37.60% | 210 | 152 | 4755 | 56386 |
| 18 | 0.43277 | 37.60% | 2230 | 5898 | 2735 | 50640 |
| 19 | 0.43010 | 38.23% | 2211 | 5698 | 2754 | 50840 |
| 20 | 0.43247 | 37.89% | 2296 | 6237 | 2669 | 50301 |
| 21 | 0.43347 | 37.97% | 2240 | 5801 | 2725 | 50737 |
| 22 | 0.43112 | 37.62% | 2443 | 6838 | 2522 | 49700 |
| 23 | 0.43058 | 37.74% | 2182 | 5592 | 2783 | 50946 |
| 24 | 0.43342 | 38.09% | 2231 | 5913 | 2734 | 50625 |

**Exact saved runs:**

- Row 17: [`20261202T214510_652062Z_ea852d`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214510_652062Z_ea852d/>).
- Row 18: [`20261202T214511_616988Z_639784`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214511_616988Z_639784/>).
- Row 19: [`20261202T214547_650928Z_472e5f`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214547_650928Z_472e5f/>).
- Row 20: [`20261202T214622_377993Z_f6d8da`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214622_377993Z_f6d8da/>).
- Row 21: [`20261202T214654_619165Z_627f4f`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214654_619165Z_627f4f/>).
- Row 22: [`20261202T214730_093551Z_bd87be`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214730_093551Z_bd87be/>).
- Row 23: [`20261202T214807_226062Z_4ecef7`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214807_226062Z_4ecef7/>).
- Row 24: [`20261202T214844_534579Z_b23b64`](<../artifacts/experiments/lightgbm_weight_threshold/20261202T214844_534579Z_b23b64/>).

### [05_xgboost_cv.ipynb](05_xgboost_cv.ipynb)

Tests six XGBoost configurations on original history using training CV. Fits text preparation inside each fold, preserves numeric NaNs, chooses by mean fold AP, and saves only the selected model with its OOF threshold.

**Output:** `artifacts/experiments/xgboost_cv/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | XGBoost CV: F: deeper weighted + OOF threshold | 0.346334 | 85.85% | 0.29358 | 0.78887 | 27.40% | 45.66% | 34.25% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 25 | 0.43571 | 38.53% | 2267 | 6007 | 2698 | 50531 |

**Exact saved runs:**

- Row 25: [`20261202T223059_586151Z_078b1e`](<../artifacts/experiments/xgboost_cv/20261202T223059_586151Z_078b1e/>).

### [06_catboost_cv.ipynb](06_catboost_cv.ipynb)

Tests six CatBoost configurations on original history. Uses native categorical strings and numeric NaNs, selects by training CV AP, and saves the winner with an OOF threshold and feature importance.

**Output:** `artifacts/experiments/catboost_cv/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 26 | CatBoost CV: F: deeper weighted + OOF threshold | 0.359174 | 86.74% | 0.28928 | 0.78702 | 28.63% | 43.02% | 34.38% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 26 | 0.43588 | 38.25% | 2136 | 5324 | 2829 | 51214 |

**Exact saved runs:**

- Row 26: [`20261202T232012_253439Z_91b619`](<../artifacts/experiments/catboost_cv/20261202T232012_253439Z_91b619/>).

### [07_blending.ipynb](07_blending.ipynb)

Averages existing original-model probabilities for two fixed recipes. Checks applicant/label alignment, selects thresholds and recipe using training OOF, and compares validation. No model is retrained.

**Output:** `artifacts/experiments/blending/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 27 | Blend v1: LGBM + XGB | 0.245715 | 85.45% | 0.29560 | 0.79020 | 27.06% | 47.31% | 34.43% |
| 28 | Blend v1: LGBM + XGB + CatBoost | 0.286657 | 86.25% | 0.29611 | 0.79043 | 28.20% | 45.48% | 34.82% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 27 | 0.43952 | 38.77% | 2349 | 6331 | 2616 | 50207 |
| 28 | 0.44400 | 38.65% | 2258 | 5748 | 2707 | 50790 |

**Exact saved runs:**

- Row 27: [`20261203T162003_420384Z_cd4157`](<../artifacts/experiments/blending/20261203T162003_420384Z_cd4157/>).
- Row 28: [`20261203T162004_192123Z_0f31ab`](<../artifacts/experiments/blending/20261203T162004_192123Z_0f31ab/>).

### [08_error_analysis.ipynb](08_error_analysis.ipynb)

Uses original native-LightGBM training OOF predictions to inspect four error groups, feature medians, missingness, age/credit-ratio/external-score groups, example errors and blend error changes. No fitting or validation analysis.

**Output:** `artifacts/error_analysis/<report_id>/ (summary and example CSVs`; `analysis_metadata.json)`.

**results.csv:** no additional rows directly produced by this file.

### [09_history_diagnosis.ipynb](09_history_diagnosis.ipynb)

Audits raw IDs/timing, independently checks four installment formulas, measures mapping exclusions across three sources, checks the small bureau missing-sum issue, and creates seven candidate recent-payment features. Uses training OOF only for group investigation.

**Output:** `artifacts/error_analysis/history_<report_id>/ (candidate_recent_installment_features.parquet, formula_checks.csv, all_history_mapping_coverage.csv, group reports and diagnosis.json)`.

**results.csv:** no additional rows directly produced by this file.

### [10_lightgbm_recent_history_trial.ipynb](10_lightgbm_recent_history_trial.ipynb)

Tests seven candidate installment features on the ORIGINAL combined history, with fixed baseline parameters, the same folds and OOF threshold selection. It does not rebuild excluded POS/card summaries. Training CV did not favor the candidate.

**Output:** `artifacts/controlled_trials/recent_installments/<trial_id>/`.

**Index registration:** this trial was explicitly added to results.csv after execution. The current notebook saves its separate trial folder; it does not automatically append new future trial runs to the master index. Missing index metrics were calculated from the saved predictions, without refitting.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 29 | LGBM: original history + seven features | 0.162803 | 86.26% | 0.29553 | 0.78949 | 28.17% | 45.30% | 34.74% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 29 | 0.44110 | 38.61% | 2249 | 5734 | 2716 | 50804 |

**Exact saved runs:**

- Row 29: [`20261203T185821_077024Z_ea58cb`](<../artifacts/controlled_trials/recent_installments/20261203T185821_077024Z_ea58cb/>).

### [11_lightgbm_recovered_history_trial.ipynb](11_lightgbm_recovered_history_trial.ipynb)

Tests recovered POS/installment/card features using fixed baseline parameters and the original split. Does NOT add the seven new features. Training CV favors it by a tiny amount; compare the recorded fold differences.

**Output:** `artifacts/controlled_trials/recovered_history/<trial_id>/`.

**Index registration:** this trial was explicitly added to results.csv after execution. The current notebook saves its separate trial folder; it does not automatically append new future trial runs to the master index. Missing index metrics were calculated from the saved predictions, without refitting.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | LGBM: recovered history only | 0.168736 | 86.74% | 0.29439 | 0.79013 | 28.84% | 43.83% | 34.79% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 30 | 0.44106 | 38.43% | 2176 | 5369 | 2789 | 51169 |

**Exact saved runs:**

- Row 30: [`20261203T193842_742316Z_d11b33`](<../artifacts/controlled_trials/recovered_history/20261203T193842_742316Z_d11b33/>).

### [12_blending_v2.ipynb](12_blending_v2.ipynb)

Requires the three NEW completed v2 models. Selects the newest completed run of each family, verifies identical source fingerprints and ordered 537 input features, and tests equal-weight LGBM+XGB and LGBM+XGB+CatBoost recipes. Selects recipe by OOF AP and thresholds by OOF F1. No old-model fallback and no retraining.

**Output:** `artifacts/experiments/blending v2/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 34 | Blend v2: LGBM + XGB | 0.258924 | 86.34% | 0.29605 | 0.79002 | 28.33% | 45.28% | 34.86% |
| 35 | Blend v2: LGBM + XGB + CatBoost | 0.274384 | 85.47% | 0.29689 | 0.79057 | 27.26% | 47.96% | 34.76% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 34 | 0.44052 | 38.81% | 2248 | 5686 | 2717 | 50852 |
| 35 | 0.44013 | 38.55% | 2381 | 6353 | 2584 | 50185 |

**Exact saved runs:**

- Row 34: [`20261203T213403_046633Z_885702`](<../artifacts/experiments/blending v2/20261203T213403_046633Z_885702/>).
- Row 35: [`20261203T213403_810318Z_9a1907`](<../artifacts/experiments/blending v2/20261203T213403_810318Z_9a1907/>).

### [13_prepare_blending_v2_data.ipynb](13_prepare_blending_v2_data.ipynb)

Joins recovered v1 tables with the seven candidate features. Preserves IDs/order/TARGET and writes shared v2 train/test data plus fingerprints. Count features become zero when no corresponding entries exist; rates/delays remain missing. No estimator is fitted.

**Output:** `No model artifact. Data: data/interim/recovered_history_v2/application_train_with_history.parquet`; `application_test_with_history.parquet`; `data_manifest.json`.

**results.csv:** no additional rows directly produced by this file.

### [14_lightgbm_v2.ipynb](14_lightgbm_v2.ipynb)

Retrains NEW LightGBM on recovered history PLUS seven features. Searches six configurations using fold-safe three-fold CV, selects by AP, generates OOF scores/threshold and evaluates validation.

**Output:** `artifacts/experiments/blending v2/models/lightgbm_v2/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 31 | LGBM v2: recovered history + seven features | 0.159007 | 86.00% | 0.29499 | 0.79003 | 27.87% | 46.20% | 34.77% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 31 | 0.44334 | 38.81% | 2294 | 5937 | 2671 | 50601 |

**Exact saved runs:**

- Row 31: [`20261203T204506_246982Z_1309a5`](<../artifacts/experiments/blending v2/models/lightgbm_v2/20261203T204506_246982Z_1309a5/>).

### [15_xgboost_v2.ipynb](15_xgboost_v2.ipynb)

Retrains NEW XGBoost on the same updated 537-feature data. Compares six configurations, selects by training CV AP, refits the winner and saves OOF/validation scores and threshold.

**Output:** `artifacts/experiments/blending v2/models/xgboost_v2/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | XGBoost v2: recovered history + seven features | 0.345120 | 85.84% | 0.29317 | 0.78841 | 27.64% | 46.59% | 34.70% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 32 | 0.43686 | 38.39% | 2313 | 6054 | 2652 | 50484 |

**Exact saved runs:**

- Row 32: [`20261203T210107_565458Z_6f785a`](<../artifacts/experiments/blending v2/models/xgboost_v2/20261203T210107_565458Z_6f785a/>).

### [16_catboost_v2.ipynb](16_catboost_v2.ipynb)

Retrains NEW CatBoost on the same updated data using native categorical handling. Compares six configurations, chooses by training CV AP, refits and saves the native model, scores and threshold.

**Output:** `artifacts/experiments/blending v2/models/catboost_v2/<run_id>/`.

| Row | Configuration | Threshold | Accuracy | AP | ROC-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 33 | CatBoost v2: recovered history + seven features | 0.336003 | 85.48% | 0.29067 | 0.78766 | 27.16% | 47.47% | 34.55% |

| Row | KS | Top-10% recall | TP: caught | FP: false alarms | FN: missed | TN |
| --- | --- | --- | --- | --- | --- | --- |
| 33 | 0.43620 | 37.95% | 2357 | 6322 | 2608 | 50216 |

**Exact saved runs:**

- Row 33: [`20261203T213055_788178Z_680cb8`](<../artifacts/experiments/blending v2/models/catboost_v2/20261203T213055_788178Z_680cb8/>).

### [experiment_tracking.py](experiment_tracking.py)

Shared saving helper for the original Logistic Regression, LightGBM and early Random Forest runs. Saves and sample-reload-checks fitted models, scores, parameters and preprocessing snapshots; appends results.csv. compare_experiments scans the older two-level experiment layout, so it does not discover nested v2 models or controlled trials; results.csv is the complete 35-entry index.

**Output:** `Called by notebooks`; `writes artifacts/experiments/<family>/<run_id>/ and appends artifacts/experiments/results.csv`.

**results.csv:** the helper appends the rows shown under its calling notebooks; it has no separate model result.

### README.md (this file)

Explains chronology, metric interpretation, file responsibilities and the current recorded results. It creates no artifacts and no result rows. Update this snapshot when new experiments are added.

### What the output files contain

| File | Purpose |
| --- | --- |
| `model.joblib` | Fitted estimator or pipeline. Original models accept the prepared 660-column layout; fold-safe pipelines accept the ordered named input table in their feature contract. Do not interchange those representations. |
| `model.cbm` | CatBoost native fitted model. Apply its saved numeric/categorical dtype and missing-marker conventions before prediction. |
| `preprocessor.joblib` | Separate preparation snapshot for old array-based experiments. New pipelines contain their preparation; CatBoost uses its native handling. Not every run has this separate file. |
| `feature_manifest.json` | Ordered input/prepared feature names and available preprocessing conventions. Controlled trials store their input feature contract in trial.json instead. |
| `run.json` / `trial.json` | Run identity, threshold and its source, data identity, metrics and other provenance. Old printed historical scores alone do not establish a recoverable model. |
| `metrics.json` | Validation metrics for the saved operating point in experiment runs. Controlled trials keep metrics inside trial.json. |
| `parameters.json` | Configuration settings for experiment runs. Controlled trials retain a baseline reference and fitted pipeline, rather than a separate parameters.json. |
| `oof_predictions.csv` | Training applicant IDs, TARGET and OOF scores, where the experiment generates OOF predictions. |
| `validation_predictions.csv` | Validation applicant IDs, TARGET, scores and thresholded predictions. |
| `cv_results.csv`, `fold_results.csv`, `search_results.csv`, `cv_comparison.csv` | Candidate search results or paired fold comparisons, depending on the notebook. |
| `threshold_comparison.csv`, `training_validation.csv`, `feature_importance.csv` | Optional operating-point, generalization-gap and feature-importance diagnostics. Importance is not causal explanation. |
| `recipe.json`, `training_comparison.csv`, `validation_comparison.csv` | Blend weights/source identities and comparison results. Blending creates a recipe and predictions, not a newly fitted model.joblib. Keep the exact source models it references. |

### How the data reaches the models

```text
Original cleaned application/history data
  -> original prepared arrays or fold-safe named-table experiments
  -> original model results / blending v1

Separate recovered-history notebooks
  notebooks/history_data/recovered_history/01_pos_cash_recovered.ipynb
  notebooks/history_data/recovered_history/02_installments_recovered.ipynb
  notebooks/history_data/recovered_history/03_credit_card_recovered.ipynb
  notebooks/history_data/recovered_history/04_combine_recovered.ipynb
  -> data/interim/recovered_history_v1/

09_history_diagnosis -> seven candidate installment features
  -> 13_prepare_blending_v2_data
  -> data/interim/recovered_history_v2/ (537 named features)
  -> 14_lightgbm_v2, 15_xgboost_v2, 16_catboost_v2
  -> artifacts/experiments/blending v2/models/<family>/<run_id>/
  -> 12_blending_v2
  -> artifacts/experiments/blending v2/<run_id>/
```

Recommended v2 run order: **13 -> 14 -> 15 -> 16 -> 12**. There is no need to rerun completed models just to read their saved scores. New model/recipe records append to results.csv; original run folders are preserved. Generated datasets, models, diagnostics and trials are ignored by Git. A GitHub checkout alone therefore does not contain the local trained artifacts; reproduce them or transfer them separately. Keep old data, models and referenced blend source folders until a deliberate archive decision is made.

### Complete results index mapping

The tables above cover every current results.csv row exactly once. The ten separately preserved historical metric-only records are not included as new fitted runs in this 35-row leaderboard. For index-level comparisons use results.csv; controlled trials and nested v2 models are not all discoverable by the original helper's directory scan.

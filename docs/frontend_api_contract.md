# React frontend API contract

Base URL: `http://localhost:8000`. Send JSON with `Content-Type: application/json`.
Three pages: Overview, Assessment (new/existing customer tabs), Model performance.

## Overview: five cards

`GET /api/v1/overview` returns:

```json
{
  "total_applications": 0,
  "risk_applications": 0,
  "needs_attention_applications": 0,
  "lower_risk_applications": 0,
  "approved_loan_amount": 0
}
```

These are real saved loan applications in PostgreSQL, not training/validation/test population counts and not unique customer counts. Explicit demo applications (`is_demo=true`) are excluded. Importing or looking up a customer alone does not increase any card. The latest assessment determines each application's band; repeated assessments don't count the application twice.

| Card | Response field | Color | Score condition |
|---|---|---|---|
| All loan applications | total_applications | Neutral | All saved non-demo loan requests |
| At risk | risk_applications | Red | score >= saved risk threshold |
| Needs attention | needs_attention_applications | Yellow | attention threshold <= score < risk threshold |
| Lower risk | lower_risk_applications | Green | score < attention threshold |
| Total approved loan amount | approved_loan_amount | Green / neutral | Sum of requested amounts for green applications |

Current boundaries: attention `0.12431740950127176`, risk `0.2743840341477459`. Read policy from `/api/v1/model/info` rather than duplicating constants in React. The attention boundary is provisional: selected from training OOF scores to flag about 80% of observed positives in yellow+red; the report in `backend/configs/risk_band_review.json` checks the reused development-validation sample. It is not a validated lending policy or calibrated probability. For this demo, the product rule is **green = approved**. The amount card uses that rule and sums each non-demo application's requested amount once, based on its latest assessment. Yellow, red, unassessed and demo applications contribute nothing. An empty green set returns 0. This is not money actually disbursed, a manual approval record, or a repayment guarantee; red does not mean refused. Amounts remain in DATASET_UNITS, not automatically EGP.

Requests without an assessment are not assigned green. They count only toward the total, if saved. Current creation saves only successful assessments, so incomplete forms are not persisted or counted. The three bands partition assessed applications, not necessarily every possible pending request.

### Table and chart

`GET /api/v1/assessments?status=all&limit=10&offset=0`

Allowed status values: `all`, `risk`, `needs_attention`, `lower_risk`. Legacy `assessed` and `awaiting` remain supported. Use the first four for the updated interface.
Response: items, total, limit, offset, status. Items contain application_id, customer_id, submitted_at, requested_credit_amount, assessment_id, assessment_status and risk_status.
Risk status: `risk` = red; `needs_attention` = yellow; `lower_risk` = green; null = no assessment. Keep risk_status separate from assessment_status.

`GET /api/v1/overview/activity?days=7` or `days=30`: returns days and items of date, submitted, assessed. Demo events are excluded from the chart too.
`GET /api/v1/assessments/{assessment_id}` retrieves a saved result.

## Assessment

The local React Review screen needs no separate endpoint. Submit both modes to `POST /api/v1/assessments`.

### New customer

See `backend/examples/new_assessment.json` for the complete short-form example:
- customer_type: new
- customer_profile.personal_information: date_of_birth, family_status, number_of_children, household_size
- customer_profile.education_and_employment: education_level, income_type, occupation (nullable), employment_start_date (nullable)
- customer_profile.financial_profile: total_income (annual), housing_situation, owns_property, owns_car, car_age_years (nullable)
- loan_request: requested_credit_amount, contract_type, goods_price (nullable), quoted_annuity (nullable), currency (DATASET_UNITS)

Do not supply customer_id for a new customer. Numbers are JSON numbers, ownership fields booleans, and unavailable values null. Car age must be null when owns_car is false. Monetary units have not been established as EGP. No currency conversion is implemented. Assessment date is optional, defaults to today, and cannot be future/inconsistent with profile dates.

The short form does not contain the full 537-feature model record. In the new-customer Review screen, upload a JSON file shaped as `{"prepared_features": {"FEATURE_NAME": 123, "OTHER_FEATURE": null}}` (optional `assessment_date`, YYYY-MM-DD). The file may contain only the remaining features; the backend derives the form fields and ratios, then merges the upload. All 537 expected feature names must exist after merging. An uploaded duplicate must match the form value; income/loan conflicts and extra names such as TARGET or SK_ID_CURR are rejected. Complete 537-feature files remain supported if consistent. Null means genuinely unavailable, not fabricated history. Missing keys return 422 feature_data_incomplete and save nothing. The browser reads JSON locally and sends an ordinary application/json assessment request, not multipart/form-data. File size limit in the UI: 1 MB. The upload is for new customers only; dataset-existing requests retrieve features themselves.

### Existing customer from the prepared training dataset

1. Enter the original dataset **SK_ID_CURR** (example: 100002), not a generated PostgreSQL ID.
2. `GET /api/v1/customers/100002` searches the entire prepared training table (307,511 applications) using `backend/configs/model_config.json` -> training_feature_table_path. This is the cleaned/featured Parquet equivalent of application_train.csv, with history joined. It is not a small demo sample, not limited to the model-training split, and not the Kaggle test file.
3. Response: customer_id and dataset_applicant_id (both SK_ID_CURR), source=prepared_training_dataset, profile, loan_request, note. TARGET and the feature dictionary are not returned.
4. Show the profile and original loan details, then allow loan changes. The data provides age_years and employment_years, not exact birth/employment dates. Those date fields are null: display the known age/duration, and do not invent dates. Other unknown fields remain null.
5. Submit customer_type=existing, customer_source=dataset, customer_id=SK_ID_CURR, loan_request to POST /api/v1/assessments. Omit customer_profile and prepared_features. The backend loads the verified row, adjusts loan amounts/type and recalculates CREDIT_INCOME_RATIO, CREDIT_GOODS_RATIO and ANNUITY_INCOME_RATIO.
6. For unchanged credit/type, omitted optional amounts reuse the original available quote. When credit/type changes, omitted new annuity and goods price become unknown (null) rather than reusing the old loan's quote. A changed goods price without a new annuity also clears the old annuity. Preserved ages/history are historical snapshot values, not refreshed production records.
7. Lookup works without PostgreSQL. With PostgreSQL connected, submission saves a new business loan and assessment and maps SK_ID_CURR to a separate generated registered_customer_id. The immediate response customer_id echoes the dataset ID, dataset_applicant_id identifies the source row, and registered_customer_id is the database foreign-key ID. Recent rows include customer_id (registered database ID) and dataset_applicant_id; use the latter for dataset lookup. Never interchange them. New-form registrations are not added to the training file.

Dataset lookup remains the default when no source is specified. Unknown dataset IDs return 404. GET lookup does not import all source rows or change Overview counts. A submitted loan is counted; explicit demos remain excluded. Training-row predictions demonstrate functionality and cannot establish independent model accuracy. The raw/prepared source files and all models remain read-only.

### Registered customer

Use `GET /api/v1/customers/{customer_id}?source=registered` with the PostgreSQL customer ID shown on an assessment result. The response includes the registered profile and the loan terms from its verified snapshot, when available. Submit with `customer_type=existing`, `customer_source=registered`, `customer_id`, and `loan_request`. For a snapshot to be reused, the loan, customer profile, and assessment date must match. An updated assessment can supply a fresh set of verified `prepared_features`.

### Prediction result

A saved response includes customer_id, application_id, assessment_id, loan_request, saved=true and assessment_status=assessed, plus risk_score, threshold, review_required, model_version, individual_scores, note and:

```json
{
  "risk_status": "needs_attention",
  "risk_color": "yellow",
  "attention_threshold": 0.12431740950127176,
  "risk_policy_version": "attention_oof_recall80_v1"
}
```

The saved original review_required flag remains score >= the red threshold. Yellow is an additional attention category; it does not change historical model evaluations. No automatic approve/refuse decision is made. Successful complete-input scoring without configured storage returns saved=false and null record IDs.

## Model performance

- `GET /api/v1/model/info`: selected model version, feature names, weights, threshold, risk_band_policy.
- `GET /api/v1/model/experiments`: saved experiment list for dropdown/comparison.
- `GET /api/v1/model/metrics`: selected model metrics and experiments.

Use experiment run_id as the selection key and its own metrics/threshold together. Metrics are recorded development-validation results, not live repayment outcomes. Missing metrics should display unavailable, not zero. This page reads artifacts, independently of PostgreSQL.

## Supporting endpoints

- `GET /health`: model state/version.
- `GET /ready`: configured database connectivity and model readiness.
- `GET /predict/features`: exact required numeric/categorical feature names.
- `POST /predict/features`: advanced direct scoring from a complete feature dictionary.
- `POST /predict`: demonstration lookup in prepared dataset Parquet by applicant_id. This does not create a business application.

Database unconfigured/unreachable returns 503; show unavailable rather than invented zeros. PostgreSQL uses local ignored backend/.env. Credentials and database files are not committed. backend/openapi.json documents implemented request schemas. No separate /api/v1/applications creation routes are used. A customer may submit multiple distinct loan applications. Repeated POSTs are not automatically deduplicated; disable repeated submit while pending.

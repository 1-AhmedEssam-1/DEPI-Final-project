# PostgreSQL integration update

PostgreSQL storage is now implemented. The endpoint paths and assessment request shapes below are unchanged, but historical statements about storage being deferred are superseded by this section.

With DATABASE_URL configured and tables initialized:
- GET /api/v1/overview returns total_applications, assessed_applications, awaiting_assessment.
- GET /api/v1/overview/activity?days=7 (or 30) returns days and items containing date, submitted, assessed.
- GET /api/v1/assessments returns items, total, limit, offset, status. Each item has application_id, customer_id, submitted_at, requested_credit_amount, assessment_id and assessment_status.
- GET /api/v1/customers/{id} returns customer_id, profile, source; unknown ID returns 404.
- POST /api/v1/assessments saves a successful prediction and returns actual customer_id, application_id, assessment_id, saved=true and assessment_status=assessed, in addition to the model result.
- GET /api/v1/assessments/{id} returns the saved result and record identifiers.

An existing customer's verified snapshot is reused only when profile, loan and assessment date match exactly. New terms require freshly prepared features. Incomplete short forms still return 422 and are not saved. Database disconnected returns 503. Counts start from actual business records, not Kaggle population totals. No automatic retry deduplication is implemented: do not submit again while a request is pending.

The original contract follows for JSON examples and field definitions; the request examples and model endpoints below remain applicable.

---

# React frontend API contract

Base URL: `http://localhost:8000`. JSON requests use `Content-Type: application/json`.

Three pages: **Overview**, **Assessment** (New customer / Existing customer), **Model performance**. A loan application is created conceptually inside Assessment; there is no separate application creation API or page required. React can keep its own page URLs; they are independent of API paths.

## 1. Overview

| Method | Endpoint | Job | Current state |
|---|---|---|---|
| GET | `/api/v1/overview` | Total, assessed, awaiting application counts | Available with PostgreSQL |
| GET | `/api/v1/overview/activity?days=7` | Daily submitted/assessed events | Available with PostgreSQL |
| GET | `/api/v1/overview/activity?days=30` | Same chart, 30 days | Available with PostgreSQL |
| GET | `/api/v1/assessments?status=all&limit=10&offset=0` | Recent records table | Available with PostgreSQL |
| GET | `/api/v1/assessments?status=awaiting&limit=10&offset=0` | Awaiting filter | Available with PostgreSQL |
| GET | `/api/v1/assessments?status=assessed&limit=10&offset=0` | Assessed filter | Available with PostgreSQL |
| GET | `/api/v1/assessments/{assessment_id}` | Saved assessment details | Available with PostgreSQL |

Counters represent loan applications, not unique customers: an existing customer can request multiple loans. If DATABASE_URL is missing, these routes return HTTP 503 (the current message instructs setting DATABASE_URL):

```json
{"detail":{"code":"storage_not_configured","message":"Customer lookup, saved records and overview activity need a storage connection. No database is configured yet.","storage_configured":false}}
```

Display an unavailable state. Do not label sample values as live data. Successful responses are described in the PostgreSQL integration section above. Intended overview fields are `total_applications`, `assessed_applications`, `awaiting_assessment`; intended activity points contain date, submitted count and assessed count. Use the implemented response fields in the integration section.

## 2. Assessment

The Review application screen can be a local React preview before submission. It does not need an endpoint. Final submission calls **one endpoint** for either tab: `POST /api/v1/assessments`.

### New customer request

```json
{
  "customer_type": "new",
  "customer_profile": {
    "personal_information": {
      "date_of_birth": "1995-06-15",
      "family_status": "Married",
      "number_of_children": 1,
      "household_size": 3
    },
    "education_and_employment": {
      "education_level": "Higher education",
      "income_type": "Working",
      "occupation": "Accountants",
      "employment_start_date": "2020-03-01"
    },
    "financial_profile": {
      "total_income": 180000,
      "housing_situation": "House / apartment",
      "owns_property": true,
      "owns_car": false,
      "car_age_years": null
    }
  },
  "loan_request": {
    "requested_credit_amount": 100000,
    "contract_type": "Cash loans",
    "goods_price": null,
    "quoted_annuity": null,
    "currency": "DATASET_UNITS"
  }
}
```

`assessment_date` is optional (YYYY-MM-DD, default today). Omit `customer_id` for new customers. `total_income` means annual income. Dates cannot be future/inconsistent; household size includes the applicant. Send JSON booleans, numbers and nulls, not display strings. Car age must be null if the person has no car. Category values should match training labels. Dataset monetary units have not been established as EGP: no currency conversion is implemented.

New customer + new loan + assessment are saved together with automatically generated, distinct customer/application/assessment IDs. Successful complete-input requests now generate and save those IDs.

### Existing customer request

1. Find customer: `GET /api/v1/customers/123` (numeric business customer ID).
2. Display and confirm the stored profile.
3. Enter a **new** loan request and submit:

```json
{
  "customer_type": "existing",
  "customer_id": 123,
  "loan_request": {
    "requested_credit_amount": 100000,
    "contract_type": "Cash loans",
    "goods_price": null,
    "quoted_annuity": null,
    "currency": "DATASET_UNITS"
  }
}
```

Do not send `customer_profile` in existing mode. Lookup reads PostgreSQL and returns customer_id, profile and source. It returns 404 for unknown IDs or 503 if the database is disconnected. Fake screenshot IDs such as `SC-1001` are not seeded records. A business customer ID is separate from Kaggle's application ID `SK_ID_CURR`.

### Feature availability and scoring result

The selected models need a 537-column prepared record. The short form supplies only a subset. Without additional verified inputs, submission returns HTTP 422:

```json
{"detail":{"code":"feature_data_incomplete","message":"Additional feature data is required before scoring. No assessment has been saved.","assessment_status":"awaiting_data","saved":false,"missing_feature_count":1,"missing_features":["example_feature"]}}
```

The count/list above are illustrative; actual missing names are computed by the API. `awaiting_data` is an unsaved request state, not a persisted Overview entry.

An integration can provide optional top-level `prepared_features` with every required feature, including explicit nulls for genuinely unknown values. Retrieve the exact names from `GET /predict/features`. These inputs are validated against profile/loan facts. Recompute affected ratios and amounts for the new loan; do not reuse a stale loan row. This is a technical integration field, not a frontend form expansion or proof that the reduced form has validated predictive performance.

Without storage configuration, complete matching prepared inputs return the unsaved HTTP 200 example below. With PostgreSQL connected, IDs are populated, saved is true, storage_configured is true and assessment_status is assessed:

```json
{
  "applicant_id": null,
  "risk_score": 0.32,
  "review_required": true,
  "threshold": 0.2743840341477459,
  "model_version": "selected-saved-run-id",
  "individual_scores": {"example_model": 0.32},
  "note": "See actual response for the score interpretation.",
  "customer_type": "new",
  "customer_id": null,
  "assessment_id": null,
  "application_id": null,
  "assessment_status": "scored_not_saved",
  "saved": false,
  "storage_configured": false
}
```

Scores and model names in this example are illustrative. `review_required` uses the saved decision threshold; do not invent medium/high bands. It is not an automatic loan approval/rejection, nor a calibrated probability of repayment.

## 3. Model performance (unchanged)

| Method | Endpoint | Use |
|---|---|---|
| GET | `/api/v1/model/info` | Selected model version, 537 features, weights and threshold |
| GET | `/api/v1/model/experiments` | Recorded experiments for model dropdown and comparison bars |
| GET | `/api/v1/model/metrics` | Selected model metrics, confusion counts and experiments |

Use the returned experiment `run_id` as the stable selection key. Display that record's own metrics and threshold together. ROC-AUC, precision, recall and confusion counts refer to saved development-validation results, not live repayment outcomes. Missing historical metrics should display unavailable, not zero. This page reads artifacts and does not require a database.

## Supporting endpoints

| Method | Endpoint | Use |
|---|---|---|
| GET | `/health` | Models loaded and version |
| GET | `/ready` | Models ready, storage configuration and business workflow readiness separately |
| GET | `/predict/features` | Required numeric/categorical feature names |
| POST | `/predict/features` | Advanced direct prepared-feature prediction |
| POST | `/predict` | Dataset demonstration lookup by `applicant_id` from configured prepared test data |

The dataset demo `/predict` does not look up a real business customer and does not save an assessment. `/ready` checks the configured database connection as well as model readiness.

Removed: `/api/v1/applications` and its subroutes; `POST /api/v1/customers`; `PATCH /api/v1/customers/{id}`. PostgreSQL is connected through DATABASE_URL; SQLite is not used. `backend/openapi.json` contains the current implemented request schemas.

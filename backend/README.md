# FastAPI + PostgreSQL backend

The three pages remain Overview, Assessment (new/existing), and Model performance. React talks to FastAPI, never directly to PostgreSQL.

## Local database

PostgreSQL is configured using ignored `backend/.env` (`DATABASE_URL`); copy `.env.example` for a different server. No credentials are committed. The local project cluster lives in ignored `backend/storage/postgres-data`, listens on 127.0.0.1 port 5433, and uses database/user `creditlens`. pgAdmin is optional; register that host/port/database/user and use the password from the local environment file.

`schema.sql` creates customers, verified customer feature snapshots, loan applications and assessment results. Business customer IDs are distinct from dataset application IDs. JSONB stores the profile/loan/feature objects. Parameterized SQL binds values; a transaction saves customer (if new), loan and result together.

The scripts do not import the full Kaggle population. The integration demonstration explicitly imports one prepared fixture as an existing customer and submits another as a newly registered customer. Both are demo records, not real new-customer evidence.

## Run

Install `backend/requirements.txt` into your Python environment, then run from the project root:

```powershell
python -m uvicorn backend.app.main:app --reload
```

If using the isolated dependencies prepared for this session, set `PYTHONPATH` to the absolute `tmp/backend_dependencies` folder first. Start the local PostgreSQL cluster with `backend/scripts/start_postgres.ps1` if it is stopped. Startup of FastAPI does not create or import database tables automatically. For an externally configured database, run `storage.initialize()` explicitly after connection setup.

`setup_local_postgres.py` initializes the downloaded runtime once, writes local credentials and creates tables. It refuses to overwrite an existing setup. The portable runtime is from EDB's official binary distribution (PostgreSQL 17.12); its SHA256 is checked before extraction. No Windows service is installed.

## Assessment behavior

- New: profile + loan + complete verified `prepared_features` -> prediction, new customer/application/assessment IDs, saved result.
- Existing: enter dataset SK_ID_CURR -> full prepared training-table lookup -> submit loan terms. The backend reads the verified 537-feature row and recomputes loan-dependent features. New missing annuity/goods quotes are not silently carried over when terms change.
- Short form without the remaining features -> 422 `feature_data_incomplete`, no customer or application saved.
- Full new-customer cold-start preparation is still a separate requirement. The successful demo uses a complete dataset fixture; it does not establish performance from 20 fields.
- The selected v2 blend and model KPIs remain unchanged. Risk scores are uncalibrated; `review_required` uses the saved threshold, not an automatic approval or guarantee.

See `docs/frontend_api_contract.md` for endpoints. `/ready` checks configured storage connectivity. Missing configuration and unreachable PostgreSQL return explicit 503 responses.

## Checks

`backend/scripts/test_postgres_predictions.py` runs real-model inference and creates two clearly labeled demo business records. It checks saved lookup, results, overview increments, chart/list responses, rejected stale features and rejected incomplete short forms. Local JSON results and a complete new-assessment request are saved under ignored `tmp/`. Repeating this script adds another pair of demo assessments. No model training is performed.

## Overview colors and demo exclusion

Four cards: total_applications, risk_applications (red), needs_attention_applications (yellow), lower_risk_applications (green). Only saved non-demo business applications contribute; not training/test populations. Bands use each application's latest assessment. No assessment is never classified green.

Risk >= 0.2743840341477459; attention >= 0.12431740950127176 and below risk; lower risk below attention. The provisional attention threshold was derived from positive training OOF scores for approximately 80% yellow+red recall; `configs/risk_band_review.json` records the development-validation check. This is a UI review policy, not approval/refusal or a calibrated PD.

`schema.sql` adds is_demo without deleting data. Mark integration fixtures explicitly as demos; they remain retrievable but are excluded from Overview, chart and recent-business lists. `scripts/check_risk_counts.py` tests all band boundaries, latest assessments, demo exclusion and filters in an isolated rolled-back transaction. `scripts/configure_risk_bands.py` regenerates the documented policy from saved predictions without model fitting. Do not casually rerun it after deploying a policy; version changes should be reviewed.

## Green approval amount

The fifth Overview card uses approved_loan_amount: sum of requested amounts for non-demo applications whose latest assessment is green (lower_risk). The user's demo rule treats green as approved. This is not money paid out. PostgreSQL sums numeric values, once per application; no green requests means 0. Currency remains DATASET_UNITS.

## Dataset customer search

`services/training_customers.py` searches all 307,511 prepared training applications by SK_ID_CURR. Config: training_feature_table_path. It reads only SK_ID_CURR and model input columns, never TARGET. The profile exposes known ages/durations, not fabricated dates. GET needs no database and never increases Overview counts. POST existing mode uses the source row and loan adjustments, then saves a new app assessment in PostgreSQL. `dataset_customer_links` separates source IDs from generated business IDs. Training-row demonstration is not an independent accuracy evaluation, nor a refreshed credit bureau lookup. Newly registered app customers are not automatically added to the immutable training data.

## New customer JSON upload

The React Review screen accepts a file with a prepared_features object (plus optional assessment_date). It sends form + loan + uploaded features in one JSON request. The server fills form-derived fields, merges the remaining features, and checks the complete expected feature contract. Duplicate form fields must agree, extra/leakage fields are rejected, and genuinely unknown measurements can be null. Uploading is not proof that history is genuine. Existing dataset applicants do not upload a file.

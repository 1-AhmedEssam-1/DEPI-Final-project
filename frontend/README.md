# CreditLens frontend

Run `npm ci` and `npm run dev` in this directory. Use `npm run build` for a production bundle. Run `node --test tests/application-contract.test.mjs` with Node 24 for the request and result schema checks.

## Live dashboards

With FastAPI running, set the API root in `frontend/.env.dev`. Overview and saved assessments also use PostgreSQL.

```dotenv
VITE_API_ROOT=http://127.0.0.1:8000/api/v1
```

Run the dev server from this directory and open `http://localhost:5173`. Vite loads `.env.dev` in `dev` mode.

```bash
npm run dev
```

Overview reads risk band counts and the low-risk requested amount from `GET /overview`. The activity chart uses submission counts from `GET /overview/activity?days=7` or `?days=30`. The recent applications table uses the selected risk filter with `GET /assessments`.

Model performance reads `GET /model/metrics` for the deployed blend and saved validation experiments. The page opens on the deployed blend and displays the recorded threshold and confusion counts for the selected run.

## API configuration

With no API root configured, the app uses fictional customers and illustrative assessments. A demo result refreshes within the same browser tab. `VITE_CURRENCY` sets the demo currency and defaults to EGP. Live assessment amounts use `DATASET_UNITS`.

The parent path of `VITE_APPLICATIONS_ENDPOINT` provides a fallback for `VITE_API_ROOT`. `VITE_OVERVIEW_API_ROOT` can override the root for Overview.

For a subpath, build with `npm run build -- --base=/creditlens/`. The host must serve the SPA entry point for deep links under that path. Configure a fallback when deploying to a static host. Fonts ship in the Vite bundle.

## Live assessments

| Method and route under /api/v1 | Request or response |
| --- | --- |
| GET /customers/{customer_id} | Returns the saved profile for a numeric customer ID. |
| POST /assessments | Scores and saves the reviewed application in one request. New customers send `customer_profile`. Existing customers send `customer_id`. |
| GET /assessments/{assessment_id} | Reloads a saved score, risk band, and loan details using the assessment ID returned by the POST. |

Use **Attach verified model features** on the Review screen to add a JSON file with `prepared_features` and an optional `assessment_date`. The values must match the reviewed customer profile and loan terms. An existing customer can also use a matching saved feature snapshot. The short form alone can return `422 feature_data_incomplete`.

The submit button is disabled while the request is in progress. FastAPI does not deduplicate separate submissions. Live request bodies and results stay out of browser storage.

## Before using scores for credit decisions

The current training manifest includes gender as well as age-related features and family status. Removing a field from the UI alone does not remove it from the model or from retrieved customer data. The deployment jurisdiction, lender, credit product and applicable policy have not been established.

Have the responsible lender and qualified local reviewer separately assess collection, use in scoring, and use for fairness monitoring for date of birth, marital status, children, gender, and proxy features. Evaluate the selected model at its intended threshold using representative deployment inputs, including applicants with missing credit history. Compare calibration and false-positive and false-negative rates across permitted audit groups, with group sizes and uncertainty. Document the threshold rationale and the source of each decision reason. No fairness evaluation or legal clearance is implied by the demo.

For a US deployment, review the rules for evaluating applicant characteristics and for giving the specific principal reasons for an adverse action. A model risk score or a generic factor ranking alone does not establish the reasons for a lender’s decision. [Regulation B § 1002.6](https://www.consumerfinance.gov/rules-policy/regulations/1002/6/) · [Regulation B § 1002.9](https://www.consumerfinance.gov/rules-policy/regulations/1002/9/)

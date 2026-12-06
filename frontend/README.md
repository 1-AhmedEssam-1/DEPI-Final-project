# ScoreCast frontend

Run `npm ci` and `npm run dev` in this directory. Use `npm run build` for a production bundle. Run `node --test tests/application-contract.test.mjs` with Node 24 for the request and result schema checks.

## Modes and currency

With no endpoint configured, the app uses fictional customers and illustrative assessments. A demo result refreshes within the same browser tab. Live mode uses the proposed FastAPI contract below. Set these Vite build variables before starting or building the app.

```dotenv
VITE_APPLICATIONS_ENDPOINT=/api/v1/applications
VITE_CURRENCY=EGP
```

The endpoint can also be an absolute URL. The overview, customer, and model routes share its parent path. The form uses one configured ISO currency for income, requested credit and goods price. Agree on this unit with the backend and the model pipeline. The result and overview use the currency in the server response. EGP is the demo default.

For a subpath, build with `npm run build -- --base=/scorecast/`. The host must serve the SPA entry point for deep links under that path. Configure a fallback when deploying to a static host. Fonts ship in the Vite bundle.

## Proposed HTTP contract

| Method and route under /api/v1 | Request or response |
| --- | --- |
| GET /customers/{id} | Return `{ customer_id, name }` for the selected customer. HTTP 404 indicates no matching record. |
| POST /applications | For a new customer accept the four nested groups in `applicationSchema`. For an existing customer accept only `{ customer_id, loan_request }`. Resolve the authorized profile server-side. Return `{ application_id }`. |
| POST /applications/{id}/assess | Compute and save the assessment and return the result envelope below. |
| GET /applications/{id} | Return the same saved result envelope for a result-page visit or refresh. Authorize access for every ID. |
| GET /overview | Return `totalApplications`, `assessedApplications`, `awaitingAssessment`, `currency`, `recentApplications` (id, submitted, amount, status), and chronologically ordered `activity` (ISO date, submitted, assessed). Empty arrays represent no rows. |
| GET /model/metrics | Return an array of models including name, rocAuc, threshold, trueNegative, falsePositive, falseNegative and truePositive. Return one entry if only the deployed model is available. |

Example result fixture:

```json
{
  "application_id": "42",
  "currency": "EGP",
  "loan_request": { "requested_credit_amount": 100000, "contract_type": "Cash loans", "goods_price": null },
  "assessment": {
    "probability_of_payment_difficulty": 0.18,
    "threshold": 0.5,
    "risk_band": null,
    "recommendation": null,
    "contributing_factors": []
  }
}
```

Both probability and threshold use a 0–1 scale. The score is required. Missing decision context appears as unavailable. Supply the threshold, band, recommendation and ordered applicant-specific reasons from the saved assessment together. Reopening a record must use its original model and policy version. The client never generates reasons from the form or from the demonstration values.

Both POSTs send distinct `Idempotency-Key` headers. Implement atomic deduplication per authenticated caller, operation and key, validate the request fingerprint, and replay the original response for a retry. A client header alone cannot prevent duplicate database writes. Allow the header in CORS for cross-origin deployments. A tab keeps an unresolved operation key across retries and reloads. Request bodies and real results are not written to browser storage. FastAPI validation errors may use the standard `detail[].loc` and `detail[].msg` shape.

Employment start can be null when unavailable. The 16th-birthday check is a proposed data-quality rule for this project, not a determination of local employment law. Confirm it and the nullable fields before finalizing the API schema.

## Before using scores for credit decisions

The current training manifest includes gender as well as age-related features and family status. Removing a field from the UI alone does not remove it from the model or from retrieved customer data. The deployment jurisdiction, lender, credit product and applicable policy have not been established.

Have the responsible lender and qualified local reviewer separately assess collection, use in scoring, and use for fairness monitoring for date of birth, marital status, children, gender, and proxy features. Evaluate the selected model at its intended threshold using representative deployment inputs, including applicants with missing credit history. Compare calibration and false-positive and false-negative rates across permitted audit groups, with group sizes and uncertainty. Document the threshold rationale and the source of each decision reason. No fairness evaluation or legal clearance is implied by the demo.

For a US deployment, review the rules for evaluating applicant characteristics and for giving the specific principal reasons for an adverse action. A model risk score or a generic factor ranking alone does not establish the reasons for a lender’s decision. [Regulation B § 1002.6](https://www.consumerfinance.gov/rules-policy/regulations/1002/6/) · [Regulation B § 1002.9](https://www.consumerfinance.gov/rules-policy/regulations/1002/9/)

"""Assessment behavior while database selection is deferred."""
import unittest
from unittest.mock import patch
import numpy as np
from fastapi.testclient import TestClient
from backend.app.main import app

PROFILE = {
    "personal_information": {
        "date_of_birth": "1995-06-15", "family_status": "Married",
        "number_of_children": 1, "household_size": 3,
    },
    "education_and_employment": {
        "education_level": "Higher education", "income_type": "Working",
        "occupation": "Accountants", "employment_start_date": "2020-03-01",
    },
    "financial_profile": {
        "total_income": 180000, "housing_situation": "House / apartment",
        "owns_property": True, "owns_car": False, "car_age_years": None,
    },
}
LOAN = {"requested_credit_amount": 100000, "contract_type": "Cash loans"}
FEATURES = {"AMT_CREDIT": 100000, "AMT_INCOME_TOTAL": 180000, "NAME_CONTRACT_TYPE": "Cash loans", "EXT_SOURCE_3": 0.5}


class SmallModel:
    classes_ = np.array([0, 1])

    def predict_proba(self, frame):
        return np.array([[0.7, 0.3]])


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict("os.environ", {"DATABASE_URL": ""})
        self.environment.start()
        bundle = {
            "models": {"example": SmallModel()}, "weights": {"example": 1.0},
            "threshold": 0.25, "model_version": "workflow-test", "features": list(FEATURES),
            "numeric_features": ["AMT_CREDIT", "AMT_INCOME_TOTAL", "EXT_SOURCE_3"],
            "categorical_features": ["NAME_CONTRACT_TYPE"],
        }
        self.loader = patch("backend.app.main.load_models", return_value=bundle)
        self.dataset = patch("backend.app.main.load_dataset_summary", return_value={})
        self.loader.start()
        self.dataset.start()
        self.client = TestClient(app)
        self.client.__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.environment.stop()
        self.dataset.stop()
        self.loader.stop()

    def body(self):
        return {"customer_type": "new", "customer_profile": PROFILE, "loan_request": LOAN,
                "prepared_features": FEATURES}

    def test_complete_input_scores_without_fake_saved_records(self):
        response = self.client.post("/api/v1/assessments", json=self.body())
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertAlmostEqual(result["risk_score"], 0.3)
        self.assertFalse(result["saved"])
        self.assertIsNone(result["customer_id"])
        self.assertIsNone(result["application_id"])
        self.assertIsNone(result["assessment_id"])

    def test_short_form_reports_missing_features(self):
        body = self.body()
        del body["prepared_features"]
        response = self.client.post("/api/v1/assessments", json=body)
        self.assertEqual(response.status_code, 422, response.text)
        self.assertIn("EXT_SOURCE_3", response.json()["detail"]["missing_features"])
        self.assertFalse(response.json()["detail"]["saved"])

    def test_storage_endpoints_explicitly_unavailable(self):
        for url in ["/api/v1/overview", "/api/v1/overview/activity?days=7",
                    "/api/v1/overview/activity?days=30",
                    "/api/v1/assessments?status=awaiting", "/api/v1/assessments/123"]:
            response = self.client.get(url)
            self.assertEqual(response.status_code, 503, response.text)
            self.assertEqual(response.json()["detail"]["code"], "storage_not_configured")

    def test_unknown_training_id_is_not_registered_customer_lookup(self):
        response = self.client.post("/api/v1/assessments", json={
            "customer_type": "existing", "customer_id": 123, "loan_request": LOAN})
        self.assertEqual(response.status_code, 404)

    def test_existing_customer_profile_is_loaded_before_scoring(self):
        customer={"profile":PROFILE,"features":FEATURES,
                  "loan_request":{**LOAN,"goods_price":None,"quoted_annuity":None}}
        with patch("backend.app.routes.assessments.load_training_customer", return_value=customer):
            response = self.client.post("/api/v1/assessments", json={
                "customer_type": "existing", "customer_id": 123,
                "loan_request": LOAN})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["customer_id"], 123)
        self.assertFalse(response.json()["saved"])

    def test_uploaded_remainder_is_merged_with_form_fields(self):
        body=self.body()
        body["prepared_features"]={"EXT_SOURCE_3":0.5}
        response=self.client.post("/api/v1/assessments",json=body)
        self.assertEqual(response.status_code,200,response.text)
        self.assertAlmostEqual(response.json()["risk_score"],0.3)

    def test_incomplete_upload_still_reports_missing_fields(self):
        body=self.body()
        body["prepared_features"]={"AMT_CREDIT":100000}
        response=self.client.post("/api/v1/assessments",json=body)
        self.assertEqual(response.status_code,422,response.text)
        self.assertIn("EXT_SOURCE_3",response.json()["detail"]["missing_features"])

    def test_different_loan_features_rejected(self):
        body = self.body()
        body["prepared_features"] = {**FEATURES, "AMT_CREDIT": 1}
        self.assertEqual(self.client.post("/api/v1/assessments", json=body).status_code, 422)

    def test_mode_validation_and_removed_workflow(self):
        body = self.body()
        body["customer_id"] = 123
        self.assertEqual(self.client.post("/api/v1/assessments", json=body).status_code, 422)
        self.assertEqual(self.client.get("/api/v1/applications").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/overview/activity?days=8").status_code, 422)
        self.assertEqual(self.client.get("/api/v1/assessments?status=approved").status_code, 422)

    def test_readiness_distinguishes_models_from_business_workflow(self):
        result = self.client.get("/ready").json()
        self.assertTrue(result["models_loaded"])
        self.assertFalse(result["storage_configured"])
        self.assertFalse(result["business_workflow_ready"])

"""Small API checks using a stand-in model, without requiring local model files."""

import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.model_loader import PROJECT_ROOT


class ExampleModel:
    classes_ = np.array([0, 1])

    def predict_proba(self, frame):
        return np.array([[0.7, 0.3]])


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict("os.environ", {"DATABASE_URL": ""})
        self.environment.start()
        self.dataset_patch = patch("backend.app.main.load_dataset_summary", return_value={"feature_count": 2})
        self.dataset_patch.start()
        self.bundle = {
            "models": {"example": ExampleModel()},
            "weights": {"example": 1.0},
            "threshold": 0.25,
            "model_version": "test-version",
            "features": ["income", "contract"],
            "numeric_features": ["income"],
            "categorical_features": ["contract"],
        }
        # Replace only startup model loading for these quick API tests.
        self.patcher = patch("backend.app.main.load_models", return_value=self.bundle)
        self.patcher.start()
        self.client = TestClient(app)
        self.client.__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.environment.stop()
        self.patcher.stop()
        self.dataset_patch.stop()

    def test_health_and_feature_contract(self):
        self.assertEqual(self.client.get("/health").json()["status"], "ready")
        self.assertEqual(self.client.get("/predict/features").json()["feature_count"], 2)
        self.assertEqual(self.client.get("/docs").status_code, 200)

    def test_prepared_new_applicant(self):
        response = self.client.post("/predict/features", json={
            "features": {"income": 100000, "contract": "Cash loans"},
        })
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertAlmostEqual(result["risk_score"], 0.3)
        self.assertTrue(result["review_required"])
        self.assertIsNone(result["applicant_id"])

    def test_explicit_missing_values_are_accepted(self):
        response = self.client.post("/predict/features", json={
            "features": {"income": None, "contract": None},
        })
        self.assertEqual(response.status_code, 200, response.text)

    def test_invalid_feature_requests(self):
        bad_records = [
            {"income": 1},  # Missing required feature.
            {"income": 1, "contract": "Cash", "TARGET": 1},  # Label leakage.
            {"income": "100000", "contract": "Cash"},  # Wrong numeric type.
            {"income": True, "contract": "Cash"},
            {"income": 1e100, "contract": "Cash"},  # float32 overflow.
            {"income": 10 ** 400, "contract": "Cash"},
            {"income": 1, "contract": 5},
            {"income": 1, "contract": "__MISSING__"},
        ]
        for features in bad_records:
            with self.subTest(features=str(features)[:100]):
                response = self.client.post("/predict/features", json={"features": features})
                self.assertEqual(response.status_code, 422, response.text)

    def test_invalid_ids_are_rejected(self):
        for value in ["100001", "hello", True, 1.5, -1, 0, 10 ** 30]:
            with self.subTest(value=value):
                response = self.client.post("/predict", json={"applicant_id": value})
                self.assertEqual(response.status_code, 422)

    def test_unknown_applicant_is_404(self):
        with patch("backend.app.routes.predictions.load_applicant", side_effect=LookupError("Not found")):
            response = self.client.post("/predict", json={"applicant_id": 123})
        self.assertEqual(response.status_code, 404)


if __name__ == "__main__":
    unittest.main()

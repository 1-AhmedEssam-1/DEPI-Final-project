"""Integration checks against the real saved v2 models. These do not fit models."""

import unittest
from unittest.mock import patch
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pyarrow.parquet as parquet
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.model_loader import PROJECT_ROOT, read_json, CONFIG_PATH, project_path


def json_features(row):
    # JSON needs ordinary Python numbers, not NumPy int64/float32 objects.
    values = {}
    for name, value in row.items():
        if pd.isna(value):
            values[name] = None
        else:
            values[name] = value.item() if isinstance(value, np.generic) else value
    return values


class SavedPredictionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.environment = patch.dict("os.environ", {"DATABASE_URL": ""})
        cls.environment.start()
        cls.client = TestClient(app)
        cls.client.__enter__()
        cls.bundle = app.state.models

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)
        cls.environment.stop()

    def test_api_matches_saved_validation_scores(self):
        config = read_json(CONFIG_PATH)
        blend_folder = project_path(config["blend_run_folder"])
        saved = pd.read_csv(blend_folder / "validation_predictions.csv")
        # Include both sides of the threshold and numeric/text missing values.
        examples = pd.concat([
            saved.head(2),
            saved.loc[saved["prediction"].eq(1)].head(2),
        ]).drop_duplicates("SK_ID_CURR")
        train_path = PROJECT_ROOT / "data/interim/recovered_history_v2/application_train_with_history.parquet"
        feature_rows = parquet.read_table(
            train_path, columns=["SK_ID_CURR"] + self.bundle["features"],
            filters=[("SK_ID_CURR", "in", examples["SK_ID_CURR"].tolist())],
        ).to_pandas().set_index("SK_ID_CURR")

        for _, example in examples.iterrows():
            applicant_id = int(example["SK_ID_CURR"])
            row = feature_rows.loc[applicant_id]
            values = json_features(row)
            response = self.client.post("/predict/features", json={
                "applicant_id": applicant_id, "features": values,
            })
            self.assertEqual(response.status_code, 200, response.text)
            result = response.json()
            self.assertAlmostEqual(result["risk_score"], example["probability"], places=6)
            self.assertEqual(result["review_required"], bool(example["prediction"]))
            self.assertEqual(set(result["individual_scores"]), set(self.bundle["weights"]))

    def test_test_applicant_lookup_matches_feature_endpoint(self):
        # No test TARGET is read or invented.
        first = next(parquet.ParquetFile(self.bundle["feature_path"]).iter_batches(batch_size=1)).to_pandas()
        applicant_id = int(first.iloc[0]["SK_ID_CURR"])
        row = first.iloc[0][self.bundle["features"]]
        values = json_features(row)
        by_id = self.client.post("/predict", json={"applicant_id": applicant_id})
        by_features = self.client.post("/predict/features", json={"applicant_id": applicant_id, "features": values})
        self.assertEqual(by_id.status_code, 200, by_id.text)
        self.assertEqual(by_features.status_code, 200, by_features.text)
        np.testing.assert_allclose(by_id.json()["risk_score"], by_features.json()["risk_score"])

    def test_unified_assessment_uses_real_saved_models(self):
        config = read_json(CONFIG_PATH)
        folder = project_path(config["blend_run_folder"])
        expected = pd.read_csv(folder / "validation_predictions.csv").iloc[0]
        source = PROJECT_ROOT / "data/interim/recovered_history_v2/application_train_with_history.parquet"
        row = parquet.read_table(source, columns=self.bundle["features"],
                                 filters=[("SK_ID_CURR", "=", int(expected["SK_ID_CURR"]))]).to_pandas().iloc[0]
        values = json_features(row)
        # The dataset contains relative ages, so use matching dates for this fixture.
        today = date.today()
        birth = today - timedelta(days=round(values["AGE_YEARS"] * 365.25))
        employment = values["EMPLOYMENT_YEARS"]
        start = (today - timedelta(days=round(employment * 365.25))).isoformat() if employment is not None and employment >= 0 else None
        owns_car = values["FLAG_OWN_CAR"] == "Y"
        profile = {
            "personal_information": {"date_of_birth": birth.isoformat(), "family_status": values["NAME_FAMILY_STATUS"],
                                     "number_of_children": int(values["CNT_CHILDREN"]), "household_size": int(values["CNT_FAM_MEMBERS"])},
            "education_and_employment": {"education_level": values["NAME_EDUCATION_TYPE"], "income_type": values["NAME_INCOME_TYPE"],
                                         "occupation": values["OCCUPATION_TYPE"], "employment_start_date": start},
            "financial_profile": {"total_income": values["AMT_INCOME_TOTAL"], "housing_situation": values["NAME_HOUSING_TYPE"],
                                  "owns_property": values["FLAG_OWN_REALTY"] == "Y", "owns_car": owns_car,
                                  "car_age_years": int(values["OWN_CAR_AGE"]) if owns_car and values["OWN_CAR_AGE"] is not None else None},
        }
        response = self.client.post("/api/v1/assessments", json={
            "customer_type": "new", "prepared_features": values,
            "customer_profile": profile,
            "loan_request": {"requested_credit_amount": values["AMT_CREDIT"], "contract_type": values["NAME_CONTRACT_TYPE"],
                             "goods_price": values["AMT_GOODS_PRICE"], "quoted_annuity": values["AMT_ANNUITY"]},
        })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertAlmostEqual(response.json()["risk_score"], expected["probability"], places=6)
        self.assertFalse(response.json()["saved"])
        self.assertIsNone(response.json()["customer_id"])
        metrics = self.client.get("/api/v1/model/metrics")
        self.assertEqual(metrics.status_code, 200, metrics.text)
        self.assertEqual(metrics.json()["selected_model"]["run_id"], self.bundle["model_version"])

    def test_training_lookup_searches_full_file_without_target_or_database(self):
        train_path = PROJECT_ROOT / "data/interim/recovered_history_v2/application_train_with_history.parquet"
        file=parquet.ParquetFile(train_path)
        for group in [0,file.num_row_groups-1]:
            ids=file.read_row_group(group,columns=["SK_ID_CURR"]).column(0).to_pylist()
            applicant_id=int(ids[0] if group==0 else ids[-1])
            response=self.client.get(f"/api/v1/customers/{applicant_id}")
            self.assertEqual(response.status_code,200,response.text)
            record=response.json()
            self.assertEqual(record["customer_id"],applicant_id)
            self.assertEqual(record["source"],"prepared_training_dataset")
            self.assertNotIn("TARGET",record)
            self.assertNotIn("features",record)
            self.assertIsNone(record["profile"]["personal_information"]["date_of_birth"])
        self.assertEqual(self.client.get("/api/v1/customers/1").status_code,404)

    def test_existing_training_row_predictions_and_changed_loan(self):
        train_path=PROJECT_ROOT / "data/interim/recovered_history_v2/application_train_with_history.parquet"
        first=next(parquet.ParquetFile(train_path).iter_batches(batch_size=1)).to_pandas().iloc[0]
        applicant_id=int(first["SK_ID_CURR"])
        lookup=self.client.get(f"/api/v1/customers/{applicant_id}").json()
        loan=lookup["loan_request"]
        response=self.client.post("/api/v1/assessments",json={"customer_type":"existing","customer_id":applicant_id,"loan_request":loan})
        self.assertEqual(response.status_code,200,response.text)
        direct=self.client.post("/predict/features",json={"features":json_features(first[self.bundle["features"]])})
        self.assertAlmostEqual(response.json()["risk_score"],direct.json()["risk_score"],places=6)
        self.assertFalse(response.json()["saved"])
        from backend.app.services.training_customers import load_training_customer,loan_features
        customer=load_training_customer(applicant_id,self.bundle)
        changed={**loan,"requested_credit_amount":loan["requested_credit_amount"]*1.5,"quoted_annuity":None,"goods_price":None}
        frame,effective=loan_features(customer,changed,self.bundle)
        self.assertEqual(frame.iloc[0]["AMT_CREDIT"],changed["requested_credit_amount"])
        self.assertIsNone(effective["quoted_annuity"])
        self.assertTrue(pd.isna(frame.iloc[0]["ANNUITY_INCOME_RATIO"]))
        self.assertAlmostEqual(frame.iloc[0]["CREDIT_INCOME_RATIO"],changed["requested_credit_amount"]/first["AMT_INCOME_TOTAL"])
        self.assertNotIn("TARGET",frame)
        self.assertNotIn("SK_ID_CURR",frame)


if __name__ == "__main__":
    unittest.main()

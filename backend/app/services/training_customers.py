"""Search the full cleaned/featured training table by SK_ID_CURR.
Parquet is the prepared equivalent of application_train.csv, with history joined.
"""
from pathlib import Path
import json
import math
import pandas as pd
import pyarrow.parquet as pq
from backend.app.services.feature_loader import prepare_features

ROOT=Path(__file__).resolve().parents[3]

def load_training_customer(applicant_id, bundle):
    config=json.loads((ROOT/"backend/configs/model_config.json").read_text())
    path=ROOT/config["training_feature_table_path"]
    # Search every row group; never restrict to a sample or read TARGET.
    frame=pq.read_table(path,columns=["SK_ID_CURR"]+bundle["features"],
                        filters=[("SK_ID_CURR","=",applicant_id)]).to_pandas()
    if frame.empty:
        raise LookupError("SK_ID_CURR was not found in the prepared training dataset.")
    if len(frame)!=1:
        raise RuntimeError("Duplicate SK_ID_CURR in the prepared training dataset.")
    values={}
    for name,value in frame.iloc[0][bundle["features"]].items():
        values[name]=None if pd.isna(value) else value.item() if hasattr(value,"item") else value
    def yes_no(name):
        return {"Y":True,"N":False}.get(values.get(name))
    # Only age/duration are known: do not invent a birth date or employment date.
    profile={
      "personal_information":{"date_of_birth":None,"age_years":values.get("AGE_YEARS"),
        "family_status":values.get("NAME_FAMILY_STATUS"),"number_of_children":values.get("CNT_CHILDREN"),
        "household_size":values.get("CNT_FAM_MEMBERS")},
      "education_and_employment":{"education_level":values.get("NAME_EDUCATION_TYPE"),
        "income_type":values.get("NAME_INCOME_TYPE"),"occupation":values.get("OCCUPATION_TYPE"),
        "employment_start_date":None,"employment_years":values.get("EMPLOYMENT_YEARS")},
      "financial_profile":{"total_income":values.get("AMT_INCOME_TOTAL"),
        "housing_situation":values.get("NAME_HOUSING_TYPE"),"owns_property":yes_no("FLAG_OWN_REALTY"),
        "owns_car":yes_no("FLAG_OWN_CAR"),"car_age_years":values.get("OWN_CAR_AGE")}}
    return {"customer_id":applicant_id,"dataset_applicant_id":applicant_id,"source":"prepared_training_dataset",
      "profile":profile,"loan_request":{"requested_credit_amount":values.get("AMT_CREDIT"),
        "contract_type":values.get("NAME_CONTRACT_TYPE"),"goods_price":values.get("AMT_GOODS_PRICE"),
        "quoted_annuity":values.get("AMT_ANNUITY"),"currency":"DATASET_UNITS"},"features":values,
      "note":"Historical dataset snapshot; ages are relative to its original application, not updated real-world data. Training-row predictions are not independent evaluation."}

def loan_features(customer, loan, bundle):
    values=customer["features"].copy()
    old=customer["loan_request"]
    changed=any(loan[key]!=old[key] for key in ("requested_credit_amount","contract_type"))
    # Unchanged loan: omitted optional amounts retain the original known quote.
    # Changed loan: absent new annuity/goods price are unknown, never stale quotes.
    goods=loan["goods_price"] if changed or loan["goods_price"] is not None else old["goods_price"]
    annuity=loan["quoted_annuity"] if changed or loan["quoted_annuity"] is not None else old["quoted_annuity"]
    if goods!=old["goods_price"] and loan["quoted_annuity"] is None:
        annuity=None
    credit=loan["requested_credit_amount"]
    def ratio(numerator, denominator):
        if numerator is None or denominator is None or denominator<=0:
            return None
        value=numerator/denominator
        return value if math.isfinite(value) else None
    values.update({"AMT_CREDIT":credit,"NAME_CONTRACT_TYPE":loan["contract_type"],
      "AMT_GOODS_PRICE":goods,"AMT_ANNUITY":annuity,
      "CREDIT_INCOME_RATIO":ratio(credit,values.get("AMT_INCOME_TOTAL")),
      "CREDIT_GOODS_RATIO":ratio(credit,goods),
      "ANNUITY_INCOME_RATIO":ratio(annuity,values.get("AMT_INCOME_TOTAL"))})
    features=prepare_features({name:values[name] for name in bundle["features"]},bundle)
    return features,{**loan,"goods_price":goods,"quoted_annuity":annuity}

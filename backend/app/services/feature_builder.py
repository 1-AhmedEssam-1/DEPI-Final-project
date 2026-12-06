"""Build the form-derived features and require verified remaining model inputs."""

from datetime import date
import math

from backend.app.services.feature_loader import prepare_features


class MissingFeatureData(ValueError):
    def __init__(self, missing_features):
        super().__init__("Additional feature data is required before scoring. No assessment has been saved.")
        self.missing_features = missing_features


def form_features(application):
    """These formulas follow the application preprocessing notebook."""
    profile = application["customer_profile"]
    personal = profile["personal_information"]
    work = profile["education_and_employment"]
    finance = profile["financial_profile"]
    loan = application["loan_request"]
    application_date = date.fromisoformat(application["application_date"])
    birth = date.fromisoformat(personal["date_of_birth"])
    income = finance["total_income"]
    credit = loan["requested_credit_amount"]

    features = {
        "AGE_YEARS": (application_date - birth).days / 365.25,
        "NAME_FAMILY_STATUS": personal["family_status"],
        "CNT_CHILDREN": personal["number_of_children"],
        "CNT_FAM_MEMBERS": personal["household_size"],
        "NAME_EDUCATION_TYPE": work["education_level"],
        "NAME_INCOME_TYPE": work["income_type"],
        "AMT_INCOME_TOTAL": income,
        "NAME_HOUSING_TYPE": finance["housing_situation"],
        "FLAG_OWN_REALTY": "Y" if finance["owns_property"] else "N",
        "FLAG_OWN_CAR": "Y" if finance["owns_car"] else "N",
        "AMT_CREDIT": credit,
        "NAME_CONTRACT_TYPE": loan["contract_type"],
        "CREDIT_INCOME_RATIO": credit / income,
    }
    if work["occupation"] is not None:
        features["OCCUPATION_TYPE"] = work["occupation"]
    if work["employment_start_date"] is not None:
        start = date.fromisoformat(work["employment_start_date"])
        features["EMPLOYMENT_YEARS"] = (application_date - start).days / 365.25
    if finance["car_age_years"] is not None:
        features["OWN_CAR_AGE"] = finance["car_age_years"]
        features["OWN_CAR_AGE_MISSING"] = 0
    if loan["goods_price"] is not None:
        features["AMT_GOODS_PRICE"] = loan["goods_price"]
        features["CREDIT_GOODS_RATIO"] = credit / loan["goods_price"]
    if loan["quoted_annuity"] is not None:
        features["AMT_ANNUITY"] = loan["quoted_annuity"]
        features["ANNUITY_INCOME_RATIO"] = loan["quoted_annuity"] / income
    return features


def validate_prepared_features(application, values, bundle):
    frame = prepare_features(values, bundle)
    # Do not attach an old application's features to a changed loan or profile.
    for name, expected in form_features(application).items():
        if name not in bundle["features"]:
            continue
        actual = values[name]
        if isinstance(expected, str):
            matches = actual == expected
        else:
            matches = actual is not None and math.isclose(float(actual), expected, rel_tol=1e-5, abs_tol=1e-5)
        if not matches:
            raise ValueError("Prepared feature disagrees with this application: " + name)
    return frame


def build_features(application, prepared_values, bundle):
    # The form supplies known values; the JSON file may supply only the rest.
    known = {name:value for name,value in form_features(application).items()
             if name in bundle["features"]}
    merged = {**known, **(prepared_values or {})}
    missing = sorted(set(bundle["features"]) - set(merged))
    if missing:
        raise MissingFeatureData(missing)
    # Also validates supplied duplicates: an uploaded income/loan cannot silently
    # override the matching form fields. Unknown/extra names are rejected too.
    return validate_prepared_features(application, merged, bundle)

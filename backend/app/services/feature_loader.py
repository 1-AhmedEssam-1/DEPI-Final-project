"""Retrieve an existing applicant or validate a supplied prepared feature record."""

import math

import numpy as np
import pandas as pd
import pyarrow.parquet as parquet


def load_applicant(applicant_id, bundle):
    # Read only this applicant's prepared row; never pass ID or TARGET to a model.
    table = parquet.read_table(
        bundle["feature_path"],
        columns=["SK_ID_CURR"] + bundle["features"],
        filters=[("SK_ID_CURR", "=", applicant_id)],
    ).to_pandas()
    if table.empty:
        raise LookupError("Applicant ID was not found in the prepared applicant data.")
    if len(table) != 1:
        raise RuntimeError("The prepared data contains a duplicate applicant ID.")
    return table[bundle["features"]].copy()


def prepare_features(values, bundle):
    # For new applicants, require the complete feature contract, not a partial form.
    expected = set(bundle["features"])
    missing = sorted(expected - set(values))
    extra = sorted(set(values) - expected)
    if missing or extra:
        raise ValueError(
            f"Expected all {len(expected)} prepared features. "
            f"Missing {len(missing)}: {missing[:10]}. "
            f"Unexpected {len(extra)}: {extra[:10]}. "
            "Use null for an unknown value; do not include TARGET or SK_ID_CURR."
        )

    for name in bundle["numeric_features"]:
        value = values[name]
        if value is None:
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(name + " must be a number or null.")
        # The training code used float32. Reject values that overflow that type.
        if abs(value) > float(np.finfo(np.float32).max) or not math.isfinite(value):
            raise ValueError(name + " must be a finite float32-compatible number.")

    for name in bundle["categorical_features"]:
        value = values[name]
        if value is not None and not isinstance(value, str):
            raise ValueError(name + " must be text or null.")
        if value == "__MISSING__":
            raise ValueError(name + ": use null instead of the reserved __MISSING__ marker.")

    return pd.DataFrame([values], columns=bundle["features"])

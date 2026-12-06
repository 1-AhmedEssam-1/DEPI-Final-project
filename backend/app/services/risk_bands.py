"""Red/yellow/green are score groups, not approval or repayment guarantees."""
from pathlib import Path
import json

POLICY = json.loads((Path(__file__).resolve().parents[2]/"configs/risk_bands.json").read_text())


def risk_details(score, threshold):
    lower = POLICY["attention_threshold"]
    if not 0 < lower < threshold <= 1:
        raise ValueError("Risk band boundaries must be ordered.")
    if score >= threshold:
        status, color = "risk", "red"
    elif score >= lower:
        status, color = "needs_attention", "yellow"
    else:
        status, color = "lower_risk", "green"
    return {"risk_status": status, "risk_color": color,
            "attention_threshold": lower, "risk_policy_version": POLICY["version"]}

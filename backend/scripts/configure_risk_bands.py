"""Derive a provisional attention boundary from saved training OOF scores; no fitting."""
from pathlib import Path
import sys,json,hashlib
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/"tmp/backend_dependencies"))
import pandas as pd
config=json.loads((root/"backend/configs/model_config.json").read_text())
folder=root/config["blend_run_folder"]
run=json.loads((folder/"run.json").read_text())
oof=pd.read_csv(folder/"oof_predictions.csv")
# UI review policy: include approximately 80% of observed positives in yellow+red.
# This is a provisional operational target, not a validated lending rule.
lower=float(oof.loc[oof.TARGET.eq(1),"probability"].quantile(.2))
upper=run["threshold"]
assert 0<lower<upper<1
policy={"version":"attention_oof_recall80_v1","model_version":run["run_id"],
 "attention_threshold":lower,"risk_threshold":upper,"provisional":True,
 "method":"20th percentile of positive training OOF scores; approximately 80% OOF recall for yellow + red",
 "note":"Uncalibrated model score bands. Not safe/approved/refused; validation is reused development data.",
 "source_sha256":hashlib.sha256((folder/"oof_predictions.csv").read_bytes()).hexdigest()}
(root/"backend/configs/risk_bands.json").write_text(json.dumps(policy,indent=2))
report={"policy":policy,"summaries":{}}
for name,df in [("training_oof",oof),("development_validation",pd.read_csv(folder/"validation_predictions.csv"))]:
 bands=pd.cut(df.probability,[-float("inf"),lower,upper,float("inf")],labels=["lower_risk","needs_attention","risk"],right=False)
 report["summaries"][name]=[{"band":str(band),"applications":len(group),"payment_difficulties":int(group.TARGET.sum()),"observed_positive_rate":float(group.TARGET.mean())} for band,group in df.groupby(bands,observed=True)]
(root/"backend/configs/risk_band_review.json").write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))

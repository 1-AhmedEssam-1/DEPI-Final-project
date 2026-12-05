"""Create a full JSON example from one existing prepared application-test row."""

from pathlib import Path
import json

import pyarrow.parquet as parquet


root = Path(__file__).resolve().parents[2]
config = json.loads((root / "backend/configs/model_config.json").read_text())
source = root / config["feature_table_path"]
# Reading a batch of one avoids loading the whole dataset for an example.
record = next(parquet.ParquetFile(source).iter_batches(batch_size=1)).to_pylist()[0]
applicant_id = record.pop("SK_ID_CURR")
record.pop("TARGET", None)
request = {"applicant_id": applicant_id, "features": record}
output = root / "tmp/prepared_applicant_request.json"
output.parent.mkdir(exist_ok=True)
output.write_text(json.dumps(request, indent=2, allow_nan=False), encoding="utf-8")
print("Saved a prepared example request:", output)
print("This uses an existing test applicant, not a newly collected customer.")

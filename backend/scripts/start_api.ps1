# Uses the isolated Python libraries installed for this project session.
$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$env:PYTHONPATH = Join-Path $projectRoot "tmp/backend_dependencies"
Set-Location -LiteralPath $projectRoot
& python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000

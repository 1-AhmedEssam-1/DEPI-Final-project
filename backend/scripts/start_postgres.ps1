# Run from any folder. Starts only this project cluster on loopback port 5433.
$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$pgControl = Join-Path $projectRoot "tmp/postgresql-server/pgsql/bin/pg_ctl.exe"
$clusterPath = Join-Path $projectRoot "backend/storage/postgres-data"
$logPath = Join-Path $projectRoot "backend/storage/postgres.log"
& $pgControl -D $clusterPath -l $logPath -o "-h 127.0.0.1 -p 5433" -w start

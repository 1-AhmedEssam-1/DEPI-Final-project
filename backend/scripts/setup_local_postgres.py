"""Initialize the downloaded local PostgreSQL cluster once. No administrator service."""
from pathlib import Path
import secrets
import subprocess
import sys

root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/"tmp/backend_dependencies"))
import psycopg
from psycopg import sql

binary=root/"tmp/postgresql-server/pgsql/bin"
data=root/"backend/storage/postgres-data"
env=root/"backend/.env"
if env.exists() or (data/"PG_VERSION").exists():
    raise SystemExit("Local setup already exists. Start the existing cluster instead of overwriting it.")
data.parent.mkdir(parents=True,exist_ok=True)
admin=secrets.token_urlsafe(32); password=secrets.token_urlsafe(32)
pw=root/"tmp/postgres-init-password.txt"
pw.write_text(admin)
(root/"backend/storage/admin.env").write_text("PGPASSWORD="+admin+"\n")
try:
    subprocess.run([str(binary/"initdb.exe"),"-D",str(data),"-U","postgres","--pwfile",str(pw),"-A","scram-sha-256","-E","UTF8","--locale=C"],check=True)
finally:
    pw.unlink(missing_ok=True)
subprocess.run([str(binary/"pg_ctl.exe"),"-D",str(data),"-l",str(data.parent/"postgres.log"),"-o","-h 127.0.0.1 -p 5433","-w","start"],check=True)
with psycopg.connect(host="127.0.0.1",port=5433,user="postgres",password=admin,dbname="postgres",autocommit=True) as conn:
    conn.execute(sql.SQL("CREATE ROLE creditlens LOGIN PASSWORD {}").format(sql.Literal(password)))
    conn.execute("CREATE DATABASE creditlens OWNER creditlens")
env.write_text("DATABASE_URL=postgresql://creditlens:"+password+"@127.0.0.1:5433/creditlens\n")
(root/"backend/storage/admin.env").write_text("PGPASSWORD="+admin+"\n")
sys.path.insert(0,str(root))
from backend.app.services import storage
storage.initialize()
print("PostgreSQL ready: 127.0.0.1:5433 / creditlens. Credentials saved locally, not printed.")

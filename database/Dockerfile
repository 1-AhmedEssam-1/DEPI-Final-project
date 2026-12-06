# Start from the official PostgreSQL image.
FROM postgres:17.12-bookworm

# Create our tables when a new database volume is initialized.
COPY backend/schema.sql /docker-entrypoint-initdb.d/01-schema.sql
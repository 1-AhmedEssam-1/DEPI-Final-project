# Linux image with Python 3.14.
FROM python:3.14-slim-bookworm

# Python output appears immediately in container logs.
# Avoid generating .pyc cache files.
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TZ=Africa/Cairo

# Project root inside the container.
WORKDIR /app

# Native library needed by tree-model libraries,
# plus timezone information.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 tzdata \
    && rm -rf /var/lib/apt/lists/*

# Install dependencies before copying application code.
COPY backend/requirements.txt /app/backend/requirements.txt

RUN python -m pip install --no-cache-dir \
    -r /app/backend/requirements.txt

# Copy only the backend files needed at runtime.
COPY backend/__init__.py /app/backend/__init__.py
COPY backend/app /app/backend/app
COPY backend/configs /app/backend/configs
COPY backend/schema.sql /app/backend/schema.sql

# Run the application as an ordinary user.
RUN useradd --create-home appuser
USER appuser

# Document the container's API port.
EXPOSE 8000

# Start FastAPI when the container starts.
CMD ["python", "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
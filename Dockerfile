FROM python:3.12-slim

ARG INSTALL_LOCAL_AI=false

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    OSINT_DATA_DIR=/app/data \
    OSINT_DISABLE_KEYRING=1 \
    OSINT_ALLOWED_HOSTS=* \
    PORT=8787

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt requirements-local-ai.txt ./
RUN pip install --upgrade pip \
    && pip install -r requirements.txt

RUN if [ "$INSTALL_LOCAL_AI" = "true" ]; then \
        pip install -r requirements-local-ai.txt \
        && python -m playwright install --with-deps chromium; \
    fi

COPY app ./app
COPY web ./web
COPY plugins ./plugins
COPY openint.py ./

RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT:-8787}/health" || exit 1

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8787} --proxy-headers --forwarded-allow-ips='*'"]

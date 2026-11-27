#!/usr/bin/env bash
set -euo pipefail
trap '' HUP

echo "=== API :${PORT:-10000} ==="
cd /app/backend
uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-10000}" &
API_PID=$!

echo "=== Mock SAP 127.0.0.1:8080 ==="
java -Xms64m -Xmx128m -jar /opt/wiremock.jar \
  --bind-address 127.0.0.1 \
  --port 8080 \
  --root-dir /app/sap-mocks \
  --global-response-templating \
  --disable-banner &
MOCK_PID=$!

ready=0
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if curl -sf -o /dev/null http://127.0.0.1:8080/__admin/mappings; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "El mock SAP no arranco"
  exit 1
fi

echo "=== Celery worker ==="
celery -A app.worker.celery_app worker --loglevel=info --concurrency=2 &
CELERY_PID=$!

trap 'kill "$API_PID" "$MOCK_PID" "$CELERY_PID" 2>/dev/null || true' TERM INT
wait "$API_PID"

import os
from uuid import uuid4

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+asyncpg://pharma:pharma123@localhost:5432/pharma_db",
)
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("JWT_SECRET", "pharma-lab-jwt-secret-change-me-32")

from fastapi.testclient import TestClient

from app.auth import issue_token
from app.main import app

BODY = {
    "customer_cuid": "b9a23ee0-238d-43e9-aa64-666ad1111111",
    "product_sku": "PARA-500",
    "quantity": "2.00",
    "market_id": "ES01",
}


def test_security_headers_on_health() -> None:
    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "strict-transport-security" not in response.headers


def test_login_rate_limit_is_429() -> None:
    ip = f"203.0.113.{uuid4().int % 200 + 1}"
    with TestClient(app) as client:
        last = None
        for _ in range(6):
            last = client.post(
                "/auth/token",
                headers={"X-Forwarded-For": ip},
                json={"username": "operador@pharma.com", "password": "wrong-pass"},
            )
    assert last is not None
    assert last.status_code == 429, last.text
    assert last.headers["content-type"].startswith("application/problem+json")
    assert last.json()["error"]["code"] == "1001-429"
    assert int(last.headers["retry-after"]) >= 1


def test_orders_rate_limit_is_429() -> None:
    token = issue_token(f"limit-{uuid4()}@pharma.com", "OPERATOR")
    headers = {"Authorization": f"Bearer {token}"}
    with TestClient(app) as client:
        last = None
        for index in range(11):
            last = client.post(
                "/orders",
                headers={**headers, "Idempotency-Key": f"rl-{index}-{uuid4().hex[:8]}"},
                json=BODY,
            )
    assert last is not None
    assert last.status_code == 429, last.text
    assert last.headers["content-type"].startswith("application/problem+json")
    assert last.json()["error"]["code"] == "1001-429"
    assert int(last.headers["retry-after"]) >= 1


def test_sku_outside_the_pattern_is_422() -> None:
    token = issue_token("operador@pharma.com", "OPERATOR")
    with TestClient(app) as client:
        response = client.post(
            "/orders",
            headers={"Authorization": f"Bearer {token}", "Idempotency-Key": f"sku-{uuid4().hex[:8]}"},
            json={**BODY, "product_sku": "para 500"},
        )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "1000-VAL"

import asyncio
import os
from uuid import uuid4

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+asyncpg://pharma:pharma123@localhost:5432/pharma_db",
)
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("JWT_SECRET", "pharma-lab-jwt-secret-change-me-32")

from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text

from app.auth import issue_token
from app.database import AsyncSessionLocal, engine, init_models
from app.idempotency_cache import remember
from app.main import app
from app.models.models import IdempotencyRecord, PharmaOrder
from app.schemas.orders import OrderCreate
from app.services.orders import create_order

BODY = {
    "customer_cuid": "b9a23ee0-238d-43e9-aa64-666ad1111111",
    "product_sku": "PARA-500",
    "quantity": "2.00",
    "market_id": "ES01",
}


def _auth() -> dict[str, str]:
    token = issue_token("operador@pharma.com", "OPERATOR")
    return {"Authorization": f"Bearer {token}"}


def _client() -> TestClient:
    client = TestClient(app)
    client.headers.update(_auth())
    return client


def test_create_then_conflict_and_get() -> None:
    key = f"ord-{uuid4()}"
    with _client() as client:
        created = client.post("/orders", headers={"Idempotency-Key": key}, json=BODY)
        assert created.status_code == 202, created.text
        payload = created.json()
        assert payload["success"] is True
        assert payload["data"]["status"] == "CREATION_PENDING"
        assert payload["meta"]["correlation_id"] == created.headers["x-correlation-id"]
        assert created.headers["x-request-id"] == created.headers["x-correlation-id"]
        order_id = payload["data"]["order_id"]

        again = client.post("/orders", headers={"Idempotency-Key": key}, json=BODY)
        assert again.status_code == 409, again.text
        assert again.json()["error"]["code"] == "1001-409"

        other = client.post(
            "/orders",
            headers={"Idempotency-Key": key},
            json={**BODY, "product_sku": "IBU-400"},
        )
        assert other.status_code == 409
        assert "otro cuerpo" in other.json()["error"]["detail"]

        fetched = client.get(f"/orders/{order_id}")
        assert fetched.status_code == 200, fetched.text
        assert fetched.json()["data"]["business_object_id"] == key

        missing = client.get(f"/orders/{uuid4()}")
        assert missing.status_code == 404
        assert missing.headers["content-type"].startswith("application/problem+json")


def test_orders_require_bearer() -> None:
    with TestClient(app) as client:
        denied = client.post("/orders", headers={"Idempotency-Key": "no-token"}, json=BODY)
        assert denied.status_code == 401
        assert denied.json()["error"]["code"] == "1000-401"
        logged = client.post(
            "/auth/token",
            json={"username": "auditor@pharma.com", "password": "pharma123"},
        )
        assert logged.status_code == 200
        assert logged.json()["data"]["role"] == "AUDITOR"


def test_missing_key_is_422() -> None:
    with _client() as client:
        response = client.post("/orders", json=BODY)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "1000-VAL"


def test_replay_after_completed() -> None:
    async def scenario() -> None:
        await engine.dispose()
        await init_models()
        key = f"ord-{uuid4()}"
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test", headers=_auth()) as client:
            created = await client.post("/orders", headers={"Idempotency-Key": key}, json=BODY)
            assert created.status_code == 202, created.text
            order_id = created.json()["data"]["order_id"]
            async with AsyncSessionLocal() as session:
                record = await session.scalar(
                    select(IdempotencyRecord).where(IdempotencyRecord.idempotency_key == key)
                )
                assert record is not None
                record.status = "COMPLETED"
                await session.commit()
                await remember(
                    key,
                    status="COMPLETED",
                    request_hash=record.request_hash,
                    response_status=record.response_status,
                    response_payload=record.response_payload,
                )
            replay = await client.post("/orders", headers={"Idempotency-Key": key}, json=BODY)
            assert replay.status_code == 202, replay.text
            assert replay.headers["idempotency-status"] == "replayed"
            assert replay.json()["data"]["order_id"] == order_id

    asyncio.run(scenario())


def test_concurrent_same_key_inserts_one_order() -> None:
    key = f"race-{uuid4()}"
    body = OrderCreate.model_validate(BODY)

    async def _race() -> tuple[int, int]:
        await engine.dispose()
        await init_models()

        async def attempt() -> str:
            async with AsyncSessionLocal() as session:
                try:
                    outcome = await create_order(session, key=key, body=body, actor="race")
                    return "created" if not outcome.replayed else "replay"
                except Exception as exc:
                    name = type(exc).__name__
                    return name

        results = await asyncio.gather(attempt(), attempt())
        async with AsyncSessionLocal() as session:
            orders = await session.scalar(
                select(func.count()).select_from(PharmaOrder).where(PharmaOrder.business_object_id == key)
            )
        return results.count("created"), int(orders or 0)

    created, orders = asyncio.run(_race())
    assert created == 1
    assert orders == 1


def test_ledger_reads_only_this_order() -> None:
    key = f"led-{uuid4().hex[:8]}"
    with _client() as client:
        created = client.post("/orders", headers={"Idempotency-Key": key}, json=BODY)
        assert created.status_code == 202, created.text
        order_id = created.json()["data"]["order_id"]
        ledger = client.get(f"/orders/{order_id}/ledger")
        assert ledger.status_code == 200, ledger.text
        data = ledger.json()["data"]
        assert data["pharma_orders"]["status"] == "CREATION_PENDING"
        assert data["pharma_orders"]["product_sku"] == "PARA-500"
        assert data["idempotency_records"]["idempotency_key"] == key
        assert data["idempotency_records"]["status"] == "PROCESSING"
        assert len(data["idempotency_records"]["request_hash"]) == 64
        assert data["order_outbox"]["order_id"] == order_id
        assert data["order_outbox"]["published_at"] is None
        assert any(row["action"] == "CREATE" for row in data["audit_logs"])
        missing = client.get(f"/orders/{uuid4()}/ledger")
        assert missing.status_code == 404
    with TestClient(app) as anon:
        denied = anon.get(f"/orders/{order_id}/ledger")
        assert denied.status_code == 401


def test_audit_log_rejects_delete() -> None:
    async def _delete() -> str:
        await engine.dispose()
        await init_models()
        async with AsyncSessionLocal() as session:
            try:
                await session.execute(
                    text(
                        "INSERT INTO audit_logs (id, entity_name, entity_id, action, actor, timestamp) "
                        "VALUES (gen_random_uuid(), 'pharma_orders', 'probe', 'CREATE', 'test', now())"
                    )
                )
                await session.commit()
                await session.execute(text("DELETE FROM audit_logs WHERE entity_id = 'probe'"))
                await session.commit()
                return "deleted"
            except Exception as exc:
                await session.rollback()
                return str(exc)

    message = asyncio.run(_delete())
    assert "append-only" in message

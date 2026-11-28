import asyncio
import os
from uuid import UUID, uuid4

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+asyncpg://pharma:pharma123@localhost:5432/pharma_db",
)
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("SAP_BASE_URL", "http://localhost:8080/salesordermanagement/v3")
os.environ.setdefault("SAP_MOCK_TOKEN", "Bearer mock-enterprise-jwt-token")
os.environ.setdefault("JWT_SECRET", "pharma-lab-jwt-secret-change-me-32")

from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from app.auth import issue_token
from app.database import AsyncSessionLocal, engine, init_models
from app.main import app
from app.models.models import AuditLog, IdempotencyRecord, OrderOutbox
from app.services.outbox import deliver_outbox

def _auth() -> dict[str, str]:
    token = issue_token("operador@pharma.com", "OPERATOR")
    return {"Authorization": f"Bearer {token}"}


BODY = {
    "customer_cuid": "b9a23ee0-238d-43e9-aa64-666ad1111111",
    "product_sku": "PARA-500",
    "quantity": "2.00",
    "market_id": "ES01",
}


async def _post_and_deliver(key: str) -> tuple[str, UUID]:
    await engine.dispose()
    await init_models()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test", headers=_auth()) as client:
        created = await client.post("/orders", headers={"Idempotency-Key": key}, json=BODY)
        assert created.status_code == 202, created.text
        order_id = UUID(created.json()["data"]["order_id"])
    async with AsyncSessionLocal() as session:
        outbox = await session.scalar(select(OrderOutbox).where(OrderOutbox.order_id == order_id))
        assert outbox is not None
        outbox_id = outbox.id
    await deliver_outbox(outbox_id, max_retries=3, retry_base=0)
    return str(order_id), outbox_id


def test_success_reaches_sap_and_keeps_replay() -> None:
    async def scenario() -> None:
        key = f"ok-{uuid4()}"
        order_id, _outbox_id = await _post_and_deliver(key)
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test", headers=_auth()) as client:
            fetched = await client.get(f"/orders/{order_id}")
            assert fetched.status_code == 200, fetched.text
            data = fetched.json()["data"]
            assert data["status"] == "TRANSFER_SUCCESSFUL"
            assert data["sap_order_id"]
            assert data["etag"] == 'W/"1"'
            replay = await client.post("/orders", headers={"Idempotency-Key": key}, json=BODY)
            assert replay.status_code == 202, replay.text
            assert replay.headers["idempotency-status"] == "replayed"
            assert replay.json()["data"]["order_id"] == order_id
            assert replay.json()["data"]["status"] == "CREATION_PENDING"

    asyncio.run(scenario())


def test_fail_prefix_retries_then_marks_failed() -> None:
    async def scenario() -> None:
        key = f"FAIL-{uuid4()}"
        order_id, _outbox_id = await _post_and_deliver(key)
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test", headers=_auth()) as client:
            fetched = await client.get(f"/orders/{order_id}")
            assert fetched.json()["data"]["status"] == "TRANSFER_FAILED"
        async with AsyncSessionLocal() as session:
            retries = await session.scalar(
                select(func.count())
                .select_from(AuditLog)
                .where(AuditLog.entity_id == order_id, AuditLog.action == "SAP_RETRY")
            )
            record = await session.scalar(
                select(IdempotencyRecord).where(IdempotencyRecord.idempotency_key == key)
            )
            outbox = await session.scalar(select(OrderOutbox).where(OrderOutbox.order_id == UUID(order_id)))
        assert retries == 4
        assert record is not None and record.status == "FAILED"
        assert outbox is not None and outbox.published_at is not None

    asyncio.run(scenario())


def test_bad_prefix_does_not_retry() -> None:
    async def scenario() -> None:
        key = f"BAD-{uuid4()}"
        order_id, _outbox_id = await _post_and_deliver(key)
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test", headers=_auth()) as client:
            fetched = await client.get(f"/orders/{order_id}")
            assert fetched.json()["data"]["status"] == "TRANSFER_FAILED"
        async with AsyncSessionLocal() as session:
            retries = await session.scalar(
                select(func.count())
                .select_from(AuditLog)
                .where(AuditLog.entity_id == order_id, AuditLog.action == "SAP_RETRY")
            )
            record = await session.scalar(
                select(IdempotencyRecord).where(IdempotencyRecord.idempotency_key == key)
            )
        assert retries == 0
        assert record is not None and record.status == "FAILED"

    asyncio.run(scenario())


def test_patch_requires_current_etag() -> None:
    async def scenario() -> None:
        order_id, _outbox_id = await _post_and_deliver(f"ok-{uuid4()}")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test", headers=_auth()) as client:
            missing = await client.patch(f"/orders/{order_id}", json={})
            assert missing.status_code == 428, missing.text
            assert missing.headers["content-type"].startswith("application/problem+json")
            assert missing.json()["error"]["code"] == "1001-428"

            stale = await client.patch(
                f"/orders/{order_id}",
                headers={"If-Match": 'W/"9"'},
                json={},
            )
            assert stale.status_code == 409, stale.text
            assert stale.json()["error"]["code"] == "1001-409"

            updated = await client.patch(
                f"/orders/{order_id}",
                headers={"If-Match": 'W/"1"'},
                json={"quantity": "3.00"},
            )
            assert updated.status_code == 200, updated.text
            assert updated.json()["data"]["etag"] == 'W/"2"'
            assert updated.headers["etag"] == 'W/"2"'
            assert updated.json()["data"]["quantity"] == "3.00"

            again = await client.patch(
                f"/orders/{order_id}",
                headers={"If-Match": 'W/"1"'},
                json={},
            )
            assert again.status_code == 409, again.text

        async with AsyncSessionLocal() as session:
            current = await client_get(session, order_id)
        assert current.etag == 'W/"2"'

    async def client_get(session, order_id: str):
        from app.models.models import PharmaOrder

        return await session.get(PharmaOrder, UUID(order_id))

    asyncio.run(scenario())

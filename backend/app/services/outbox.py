import asyncio
import logging
from uuid import UUID, uuid4
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.adapters.sap_adapter import SAPAdapter, SAPTransientError, SAPValidationError
from app.config import DATABASE_URL, SAP_MAX_RETRIES, SAP_RETRY_BASE, engine_connect_args
from app.idempotency_cache import remember
from app.models.models import AuditLog, IdempotencyRecord, OrderOutbox, PharmaOrder, utcnow

logger = logging.getLogger("pharma.outbox")
_ALLOWED = {
    "CREATION_PENDING",
    "IN_TRANSFER",
    "TRANSFER_SUCCESSFUL",
    "TRANSFER_FAILED",
    "TRANSFER_ON_HOLD",
}


def _session_factory() -> tuple[object, async_sessionmaker[AsyncSession]]:
    engine = create_async_engine(
        DATABASE_URL,
        poolclass=NullPool,
        connect_args=engine_connect_args(DATABASE_URL),
    )
    return engine, async_sessionmaker(engine, expire_on_commit=False)


def sap_payload(order: PharmaOrder) -> dict:
    quantity = order.quantity if isinstance(order.quantity, Decimal) else Decimal(order.quantity)
    return {
        "businessObjectId": order.business_object_id,
        "market": {"marketId": order.market_id},
        "customer": {"cuid": order.customer_cuid},
        "orderItems": [
            {
                "lineNumber": 1,
                "referenceId": "item1",
                "itemType": "PHYSICAL",
                "product": {
                    "externalSystemReference": {
                        "externalSystemId": "PHARMA",
                        "externalId": order.product_sku,
                    }
                },
                "quantity": {"value": float(quantity), "unit": "EA"},
            }
        ],
    }


async def deliver_outbox(
    outbox_id: UUID,
    *,
    adapter: SAPAdapter | None = None,
    max_retries: int | None = None,
    retry_base: float | None = None,
) -> None:
    adapter = adapter or SAPAdapter()
    retries = SAP_MAX_RETRIES if max_retries is None else max_retries
    base = SAP_RETRY_BASE if retry_base is None else retry_base
    correlation_id = str(uuid4())
    for attempt in range(retries + 1):
        try:
            await _attempt(outbox_id, adapter, correlation_id)
            return
        except SAPValidationError as exc:
            await _fail(outbox_id, status_code=exc.status_code, detail=str(exc))
            return
        except SAPTransientError as exc:
            await _audit(
                outbox_id,
                action="SAP_RETRY",
                new_state={"attempt": attempt + 1, "status_code": exc.status_code, "detail": str(exc)[:300]},
            )
            if attempt >= retries:
                await _fail(outbox_id, status_code=exc.status_code, detail=str(exc))
                return
            if base:
                await asyncio.sleep(base ** (attempt + 1))


async def _attempt(outbox_id: UUID, adapter: SAPAdapter, correlation_id: str) -> None:
    engine, factory = _session_factory()
    try:
        async with factory() as session:
            outbox = await session.scalar(select(OrderOutbox).where(OrderOutbox.id == outbox_id).with_for_update())
            if outbox is None or outbox.published_at is not None:
                await session.commit()
                return
            order = await session.get(PharmaOrder, outbox.order_id)
            if order is None:
                outbox.published_at = utcnow()
                await session.commit()
                return
            if order.status == "CREATION_PENDING":
                await _transition(session, order, "IN_TRANSFER", "STATUS_CHANGE")
            elif order.status in {"TRANSFER_SUCCESSFUL", "TRANSFER_FAILED"}:
                await _close(session, order, outbox)
                return
            business_object_id = order.business_object_id
            payload = sap_payload(order)
            sap_order_id = order.sap_order_id
            await session.commit()

        if sap_order_id is None:
            accepted = await adapter.create_order(payload, correlation_id)
            async with factory() as session:
                order = await session.scalar(
                    select(PharmaOrder).where(PharmaOrder.business_object_id == business_object_id)
                )
                if order is None:
                    return
                order.sap_order_id = accepted.id
                order.sap_display_id = accepted.display_id[:30]
                order.raw_sap_response = {
                    "id": accepted.id,
                    "displayId": accepted.display_id,
                    "location": accepted.location,
                }
                await session.commit()
                sap_order_id = accepted.id

        await adapter.poll_order_status(sap_order_id, 1, correlation_id)
        final = await adapter.poll_order_status(sap_order_id, 2, correlation_id)
        async with factory() as session:
            order = await session.scalar(
                select(PharmaOrder).where(PharmaOrder.business_object_id == business_object_id).with_for_update()
            )
            outbox = await session.get(OrderOutbox, outbox_id)
            if order is None or outbox is None:
                return
            next_status = final.status if final.status in _ALLOWED else "IN_TRANSFER"
            await _transition(session, order, next_status, "SAP_SYNC")
            order.etag = final.etag
            order.sap_order_id = final.id
            if next_status != "TRANSFER_SUCCESSFUL":
                await session.commit()
                raise SAPTransientError(503, f"SAP status {next_status}")
            await _close(session, order, outbox)
    finally:
        await engine.dispose()


async def _fail(outbox_id: UUID, *, status_code: int, detail: str) -> None:
    engine, factory = _session_factory()
    try:
        async with factory() as session:
            outbox = await session.get(OrderOutbox, outbox_id)
            if outbox is None or outbox.published_at is not None:
                await session.commit()
                return
            order = await session.get(PharmaOrder, outbox.order_id)
            if order is not None and order.status != "TRANSFER_FAILED":
                await _transition(
                    session,
                    order,
                    "TRANSFER_FAILED",
                    "SAP_SYNC",
                    extra={"sap_status": status_code, "detail": detail[:300]},
                )
            if order is not None:
                record = await session.scalar(
                    select(IdempotencyRecord).where(IdempotencyRecord.idempotency_key == order.business_object_id)
                )
                if record is not None and record.status == "PROCESSING":
                    record.status = "FAILED"
            outbox.published_at = utcnow()
            await session.commit()
            if order is not None and record is not None:
                await remember(
                    order.business_object_id,
                    status=record.status,
                    request_hash=record.request_hash,
                    response_status=record.response_status,
                    response_payload=record.response_payload,
                )
    finally:
        await engine.dispose()


async def _close(session: AsyncSession, order: PharmaOrder, outbox: OrderOutbox) -> None:
    record = await session.scalar(
        select(IdempotencyRecord).where(IdempotencyRecord.idempotency_key == order.business_object_id)
    )
    if record is not None and record.status == "PROCESSING" and order.status == "TRANSFER_SUCCESSFUL":
        record.status = "COMPLETED"
    if order.status in {"TRANSFER_SUCCESSFUL", "TRANSFER_FAILED"}:
        outbox.published_at = utcnow()
    await session.commit()
    if record is not None:
        await remember(
            order.business_object_id,
            status=record.status,
            request_hash=record.request_hash,
            response_status=record.response_status,
            response_payload=record.response_payload,
        )


async def _transition(
    session: AsyncSession,
    order: PharmaOrder,
    new_status: str,
    action: str,
    extra: dict | None = None,
) -> None:
    old = order.status
    if old == new_status and action == "STATUS_CHANGE":
        return
    order.status = new_status
    state = {"status": new_status}
    if extra:
        state.update(extra)
    session.add(
        AuditLog(
            entity_name="pharma_orders",
            entity_id=str(order.id),
            action=action,
            actor="sap-worker",
            old_state={"status": old},
            new_state=state,
        )
    )


async def _audit(outbox_id: UUID, *, action: str, new_state: dict) -> None:
    engine, factory = _session_factory()
    try:
        async with factory() as session:
            outbox = await session.get(OrderOutbox, outbox_id)
            if outbox is None:
                return
            session.add(
                AuditLog(
                    entity_name="pharma_orders",
                    entity_id=str(outbox.order_id),
                    action=action,
                    actor="sap-worker",
                    old_state=None,
                    new_state=new_state,
                )
            )
            await session.commit()
    finally:
        await engine.dispose()

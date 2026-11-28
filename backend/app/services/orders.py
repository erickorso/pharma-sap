import hashlib
import json
from dataclasses import dataclass
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.sap_adapter import SAPAdapter, SAPTransientError, SAPValidationError
from app.core.exceptions import PharmaError
from app.idempotency_cache import claim, remember, release
from app.models.models import AuditLog, IdempotencyRecord, OrderOutbox, PharmaOrder
from app.relay import enqueue_outbox
from app.schemas.orders import (
    LedgerAudit,
    LedgerIdempotency,
    LedgerOrder,
    LedgerOutbox,
    OrderCreate,
    OrderLedger,
    OrderPatch,
    OrderView,
)


@dataclass(frozen=True)
class AcceptedOrder:
    order_id: UUID
    status: str
    http_status: int
    replayed: bool


def _hash_body(body: OrderCreate) -> str:
    raw = json.dumps(body.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()


def _view(order: PharmaOrder) -> OrderView:
    return OrderView(
        order_id=order.id,
        status=order.status,
        business_object_id=order.business_object_id,
        customer_cuid=order.customer_cuid,
        market_id=order.market_id,
        product_sku=order.product_sku,
        quantity=order.quantity,
        etag=order.etag,
        sap_order_id=order.sap_order_id,
    )


async def create_order(
    session: AsyncSession,
    *,
    key: str,
    body: OrderCreate,
    actor: str,
    correlation_id: str | None = None,
) -> AcceptedOrder:
    digest = _hash_body(body)
    state, cached = await claim(key, digest)
    if state == "hit" and cached is not None:
        return _from_cache(cached, digest)
    record = IdempotencyRecord(idempotency_key=key, request_hash=digest, status="PROCESSING")
    try:
        async with session.begin_nested():
            session.add(record)
            await session.flush()
    except IntegrityError:
        existing = await session.scalar(
            select(IdempotencyRecord)
            .where(IdempotencyRecord.idempotency_key == key)
            .with_for_update()
        )
        if existing is None:
            if state == "owned":
                await release(key)
            raise
        await remember(
            key,
            status=existing.status,
            request_hash=existing.request_hash,
            response_status=existing.response_status,
            response_payload=existing.response_payload,
        )
        return await _existing(session, existing, digest)

    order_id = uuid4()
    order = PharmaOrder(
        id=order_id,
        business_object_id=key,
        customer_cuid=body.customer_cuid,
        market_id=body.market_id,
        product_sku=body.product_sku,
        quantity=body.quantity,
        status="CREATION_PENDING",
    )
    payload = {"order_id": str(order_id), "status": "CREATION_PENDING"}
    record.response_status = 202
    record.response_payload = payload
    session.add(order)
    await session.flush()
    outbox_id = uuid4()
    session.add(OrderOutbox(id=outbox_id, order_id=order.id))
    session.add(
        AuditLog(
            entity_name="pharma_orders",
            entity_id=str(order_id),
            action="CREATE",
            actor=actor,
            old_state=None,
            new_state={"status": "CREATION_PENDING", "business_object_id": key},
        )
    )
    try:
        await session.commit()
    except Exception:
        if state == "owned":
            await release(key)
        raise
    await remember(
        key,
        status="PROCESSING",
        request_hash=digest,
        response_status=202,
        response_payload=payload,
    )
    enqueue_outbox(outbox_id, correlation_id or str(uuid4()))
    return AcceptedOrder(order_id=order_id, status="CREATION_PENDING", http_status=202, replayed=False)


def _from_cache(cached: dict, digest: str) -> AcceptedOrder:
    if cached.get("hash") != digest:
        raise PharmaError(
            status_code=409,
            code="1001-409",
            title="Llave de idempotencia reutilizada",
            detail="La idempotency_key ya se usó con otro cuerpo.",
            type_slug="idempotency-key-reused",
        )
    payload = cached.get("response_payload")
    if cached.get("status") == "COMPLETED" and payload and cached.get("response_status"):
        return AcceptedOrder(
            order_id=UUID(payload["order_id"]),
            status=payload["status"],
            http_status=int(cached["response_status"]),
            replayed=True,
        )
    detail = (
        "La operación anterior falló."
        if cached.get("status") == "FAILED"
        else "La idempotency_key sigue en PROCESSING."
    )
    raise PharmaError(
        status_code=409,
        code="1001-409",
        title="Petición en curso",
        detail=detail,
        type_slug="idempotency-in-progress",
    )


async def _existing(
    session: AsyncSession,
    existing: IdempotencyRecord,
    digest: str,
) -> AcceptedOrder:
    if existing.request_hash != digest:
        raise PharmaError(
            status_code=409,
            code="1001-409",
            title="Llave de idempotencia reutilizada",
            detail="La idempotency_key ya se usó con otro cuerpo.",
            type_slug="idempotency-key-reused",
        )
    if existing.status == "COMPLETED" and existing.response_payload and existing.response_status:
        await session.commit()
        return AcceptedOrder(
            order_id=UUID(existing.response_payload["order_id"]),
            status=existing.response_payload["status"],
            http_status=existing.response_status,
            replayed=True,
        )
    detail = (
        "La operación anterior falló."
        if existing.status == "FAILED"
        else "La idempotency_key sigue en PROCESSING."
    )
    raise PharmaError(
        status_code=409,
        code="1001-409",
        title="Petición en curso",
        detail=detail,
        type_slug="idempotency-in-progress",
    )


_SAP_STATUS = {
    "CREATION_PENDING",
    "IN_TRANSFER",
    "TRANSFER_SUCCESSFUL",
    "TRANSFER_FAILED",
    "TRANSFER_ON_HOLD",
}


async def patch_order(
    session: AsyncSession,
    *,
    order_id: UUID,
    if_match: str | None,
    body: OrderPatch,
    actor: str,
    correlation_id: str,
    adapter: SAPAdapter | None = None,
) -> OrderView:
    if not if_match:
        raise PharmaError(
            status_code=428,
            code="1001-428",
            title="Precondición requerida",
            detail="Falta el header If-Match.",
            type_slug="precondition-required",
        )
    order = await session.get(PharmaOrder, order_id, with_for_update=True)
    if order is None:
        raise PharmaError(
            status_code=404,
            code="1000-404",
            title="No encontrado",
            detail="No hay un pedido con ese id.",
            type_slug="not-found",
        )
    if order.etag is None or order.sap_order_id is None:
        raise PharmaError(
            status_code=409,
            code="1001-409",
            title="Versión no disponible",
            detail="El pedido todavía no tiene ETag de SAP.",
            type_slug="etag-missing",
        )
    if order.etag != if_match:
        raise PharmaError(
            status_code=409,
            code="1001-409",
            title="Conflicto de versión",
            detail="If-Match no coincide con el ETag guardado.",
            type_slug="etag-conflict",
        )
    try:
        state = await (adapter or SAPAdapter()).patch_order(
            order.sap_order_id,
            body.model_dump(mode="json", exclude_none=True),
            if_match,
            correlation_id,
        )
    except SAPValidationError as exc:
        if exc.status_code == 428:
            raise PharmaError(
                status_code=428,
                code="1001-428",
                title="Precondición requerida",
                detail="SAP exige If-Match.",
                type_slug="precondition-required",
            ) from exc
        if exc.status_code == 409:
            raise PharmaError(
                status_code=409,
                code="1001-409",
                title="Conflicto de versión",
                detail="SAP rechazó el ETag.",
                type_slug="etag-conflict",
            ) from exc
        raise PharmaError(
            status_code=502,
            code="1001-502",
            title="Respuesta SAP no válida",
            detail=str(exc)[:300],
            type_slug="sap-rejected",
        ) from exc
    except SAPTransientError as exc:
        raise PharmaError(
            status_code=503,
            code="1000-011",
            title="SAP no disponible",
            detail="SAP no pudo aplicar el cambio.",
            type_slug="sap-unavailable",
        ) from exc
    if not state.etag:
        raise PharmaError(
            status_code=502,
            code="1001-502",
            title="Respuesta SAP no válida",
            detail="SAP no devolvió ETag.",
            type_slug="sap-rejected",
        )
    old_etag = order.etag
    old_quantity = str(order.quantity)
    order.etag = state.etag
    if state.status in _SAP_STATUS:
        order.status = state.status
    if body.quantity is not None:
        order.quantity = body.quantity
    session.add(
        AuditLog(
            entity_name="pharma_orders",
            entity_id=str(order.id),
            action="PATCH",
            actor=actor,
            old_state={"etag": old_etag, "quantity": old_quantity},
            new_state={"etag": order.etag, "quantity": str(order.quantity), "sap_status": state.status},
        )
    )
    await session.commit()
    return _view(order)


async def get_ledger(session: AsyncSession, order_id: UUID) -> OrderLedger:
    order = await session.get(PharmaOrder, order_id)
    if order is None:
        raise PharmaError(
            status_code=404,
            code="1000-404",
            title="No encontrado",
            detail="No hay un pedido con ese id.",
            type_slug="not-found",
        )
    record = await session.scalar(
        select(IdempotencyRecord).where(IdempotencyRecord.idempotency_key == order.business_object_id)
    )
    outbox = await session.scalar(select(OrderOutbox).where(OrderOutbox.order_id == order.id))
    audits = list(
        (
            await session.scalars(
                select(AuditLog)
                .where(AuditLog.entity_id == str(order.id))
                .order_by(AuditLog.timestamp.asc())
                .limit(12)
            )
        ).all()
    )
    return OrderLedger(
        pharma_orders=LedgerOrder(
            order_id=order.id,
            customer_cuid=order.customer_cuid,
            product_sku=order.product_sku,
            quantity=order.quantity,
            status=order.status,
            sap_order_id=order.sap_order_id,
            etag=order.etag,
        ),
        idempotency_records=(
            None
            if record is None
            else LedgerIdempotency(
                idempotency_key=record.idempotency_key,
                status=record.status,
                request_hash=record.request_hash,
            )
        ),
        order_outbox=None if outbox is None else LedgerOutbox(id=outbox.id, order_id=outbox.order_id, published_at=outbox.published_at),
        audit_logs=[
            LedgerAudit(action=row.action, actor=row.actor, timestamp=row.timestamp, new_state=row.new_state)
            for row in audits
        ],
    )


async def get_order(session: AsyncSession, order_id: UUID) -> OrderView:
    order = await session.get(PharmaOrder, order_id)
    if order is None:
        raise PharmaError(
            status_code=404,
            code="1000-404",
            title="No encontrado",
            detail="No hay un pedido con ese id.",
            type_slug="not-found",
        )
    return _view(order)

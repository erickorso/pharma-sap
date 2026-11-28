from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import require_user
from app.core.responses import correlation_id_from, ok
from app.database import get_db
from app.schemas.orders import OrderCreate, OrderPatch
from app.services.orders import create_order, get_ledger, get_order, patch_order

router = APIRouter()


@router.post("/orders", status_code=202)
async def post_order(
    request: Request,
    body: OrderCreate,
    session: Annotated[AsyncSession, Depends(get_db)],
    idempotency_key: Annotated[
        str,
        Header(
            alias="Idempotency-Key",
            min_length=1,
            max_length=50,
            pattern=r"^[A-Za-z0-9_-]{1,50}$",
        ),
    ],
    user: Annotated[dict[str, str], Depends(require_user)],
) -> JSONResponse:
    outcome = await create_order(
        session,
        key=idempotency_key,
        body=body,
        actor=user["username"][:100],
        correlation_id=correlation_id_from(request),
    )
    headers = {"Idempotency-Status": "replayed"} if outcome.replayed else None
    return ok(
        request,
        {"order_id": str(outcome.order_id), "status": outcome.status},
        status_code=outcome.http_status,
        headers=headers,
    )


@router.get("/orders/{order_id}/ledger")
async def read_ledger(
    request: Request,
    order_id: UUID,
    session: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[dict[str, str], Depends(require_user)],
) -> JSONResponse:
    ledger = await get_ledger(session, order_id)
    return ok(request, ledger.model_dump(mode="json"))


@router.get("/orders/{order_id}")
async def read_order(
    request: Request,
    order_id: UUID,
    session: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[dict[str, str], Depends(require_user)],
) -> JSONResponse:
    order = await get_order(session, order_id)
    return ok(request, order.model_dump(mode="json"))


@router.patch("/orders/{order_id}")
async def update_order(
    request: Request,
    order_id: UUID,
    body: OrderPatch,
    session: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[dict[str, str], Depends(require_user)],
    if_match: Annotated[str | None, Header(alias="If-Match")] = None,
) -> JSONResponse:
    order = await patch_order(
        session,
        order_id=order_id,
        if_match=if_match,
        body=body,
        actor=user["username"][:100],
        correlation_id=correlation_id_from(request),
    )
    return ok(
        request,
        order.model_dump(mode="json"),
        headers={"ETag": order.etag or ""},
    )

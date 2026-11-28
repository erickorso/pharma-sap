from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field


class OrderCreate(BaseModel):
    customer_cuid: str = Field(min_length=1, max_length=100)
    product_sku: str = Field(pattern=r"^[A-Z0-9-]{3,32}$")
    quantity: Decimal = Field(gt=0, le=5000)
    market_id: str = Field(default="ES01", pattern=r"^[A-Z0-9]{2,10}$")


class OrderPatch(BaseModel):
    quantity: Decimal | None = Field(default=None, gt=0, le=5000)


class OrderView(BaseModel):
    order_id: UUID
    status: str
    business_object_id: str
    customer_cuid: str
    market_id: str
    product_sku: str
    quantity: Decimal
    etag: str | None = None
    sap_order_id: str | None = None


class LedgerOrder(BaseModel):
    order_id: UUID
    customer_cuid: str
    product_sku: str
    quantity: Decimal
    status: str
    sap_order_id: str | None = None
    etag: str | None = None


class LedgerIdempotency(BaseModel):
    idempotency_key: str
    status: str
    request_hash: str


class LedgerOutbox(BaseModel):
    id: UUID
    order_id: UUID
    published_at: datetime | None = None


class LedgerAudit(BaseModel):
    action: str
    actor: str
    timestamp: datetime
    new_state: dict | None = None


class OrderLedger(BaseModel):
    pharma_orders: LedgerOrder
    idempotency_records: LedgerIdempotency | None = None
    order_outbox: LedgerOutbox | None = None
    audit_logs: list[LedgerAudit]

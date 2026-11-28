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

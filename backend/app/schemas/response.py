from datetime import datetime, timezone
from typing import Generic, TypeVar

from pydantic import BaseModel, Field, field_serializer

T = TypeVar("T")


class InvalidParam(BaseModel):
    name: str
    reason: str


class ResponseMeta(BaseModel):
    timestamp: datetime
    correlation_id: str

    @field_serializer("timestamp")
    def serialize_timestamp(self, value: datetime) -> str:
        return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class ProblemDetail(BaseModel):
    code: str
    type: str
    title: str
    status: int
    detail: str
    instance: str
    invalid_params: list[InvalidParam] | None = None


class APIResponse(BaseModel, Generic[T]):
    success: bool = True
    data: T | None = None
    error: ProblemDetail | None = None
    meta: ResponseMeta = Field(...)

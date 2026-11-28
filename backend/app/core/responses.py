import re
import uuid
from datetime import datetime, timezone
from typing import TypeVar

from fastapi import Request
from fastapi.responses import JSONResponse

from app.schemas.response import APIResponse, InvalidParam, ProblemDetail, ResponseMeta

T = TypeVar("T")

_CORRELATION = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
ERROR_TYPE_BASE = "/errors"


def correlation_id_from(request: Request) -> str:
    existing = getattr(request.state, "correlation_id", None)
    if isinstance(existing, str) and existing:
        return existing
    for name in ("x-correlation-id", "x-request-id"):
        raw = request.headers.get(name, "")
        if _CORRELATION.fullmatch(raw):
            return raw
    return str(uuid.uuid4())


def meta_for(request: Request) -> ResponseMeta:
    return ResponseMeta(
        timestamp=datetime.now(timezone.utc),
        correlation_id=correlation_id_from(request),
    )


def ok(
    request: Request,
    data: T,
    status_code: int = 200,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = APIResponse[T](success=True, data=data, error=None, meta=meta_for(request))
    response = JSONResponse(status_code=status_code, content=body.model_dump(mode="json"))
    response.headers["X-Correlation-ID"] = body.meta.correlation_id
    response.headers["X-Request-ID"] = body.meta.correlation_id
    if headers:
        response.headers.update(headers)
    return response


def problem(
    request: Request,
    *,
    status_code: int,
    code: str,
    title: str,
    detail: str,
    type_slug: str = "general",
    instance: str | None = None,
    invalid_params: list[InvalidParam] | None = None,
) -> JSONResponse:
    body = APIResponse[None](
        success=False,
        data=None,
        error=ProblemDetail(
            code=code,
            type=f"{ERROR_TYPE_BASE}/{type_slug}",
            title=title,
            status=status_code,
            detail=detail,
            instance=instance or request.url.path,
            invalid_params=invalid_params,
        ),
        meta=meta_for(request),
    )
    response = JSONResponse(
        status_code=status_code,
        content=body.model_dump(mode="json"),
        media_type="application/problem+json",
    )
    response.headers["X-Correlation-ID"] = body.meta.correlation_id
    response.headers["X-Request-ID"] = body.meta.correlation_id
    return response

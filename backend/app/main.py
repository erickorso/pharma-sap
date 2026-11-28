import logging
import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.auth import router as auth_router
from app.api.orders import router
from app.config import cors_origins
from app.core.handlers import register_exception_handlers
from app.core.responses import problem
from app.database import engine, init_models
from app.rate_limit import hit, subject_from_bearer
from app.schemas.response import APIResponse, ResponseMeta
from app.users.service import seed_lab_users

_CORRELATION = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_models()
    await seed_lab_users()
    yield
    await engine.dispose()


app = FastAPI(title="Pharma Enterprise API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_origin_regex=r"https://([a-z0-9-]+\.)?pharma-sap\.pages\.dev",
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "If-Match", "X-Correlation-ID", "X-Request-ID", "X-Actor"],
    expose_headers=["ETag", "X-Correlation-ID", "X-Request-ID", "Idempotency-Status", "Retry-After"],
)
register_exception_handlers(app)
app.include_router(auth_router)
app.include_router(router)


def _incoming_request_id(request: Request) -> str:
    for name in ("x-correlation-id", "x-request-id"):
        raw = request.headers.get(name, "")
        if _CORRELATION.fullmatch(raw):
            return raw
    return str(uuid.uuid4())


_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "testclient", "testserver"}
_LIMITS = {"/auth/token": 5, "/orders": 10}


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        hop = forwarded.split(",")[0].strip()
        if hop:
            return hop[:64]
    if request.client is None:
        return "unknown"
    return request.client.host


def _apply_security_headers(request: Request, response) -> None:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    host = (request.url.hostname or "").lower()
    if host not in _LOCAL_HOSTS:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"


async def _too_many(request: Request, bucket: str, limit: int) -> JSONResponse | None:
    allowed, retry_after = await hit(bucket, limit)
    if allowed:
        return None
    response = problem(
        request,
        status_code=429,
        code="1001-429",
        title="Demasiadas peticiones",
        detail="El límite de esta ruta se agotó. Espera y reintenta.",
        type_slug="too-many-requests",
    )
    response.headers["Retry-After"] = str(max(retry_after, 1))
    return response


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    if request.method == "POST":
        limit = _LIMITS.get(request.url.path)
        if limit is not None:
            if request.url.path == "/orders":
                identity = subject_from_bearer(request.headers.get("authorization", "")) or _client_ip(request)
                bucket = f"orders:{identity}"
            else:
                bucket = f"login:{_client_ip(request)}"
            blocked = await _too_many(request, bucket, limit)
            if blocked is not None:
                _apply_security_headers(request, blocked)
                return blocked
    response = await call_next(request)
    _apply_security_headers(request, response)
    return response


@app.middleware("http")
async def correlation_middleware(request: Request, call_next):
    request_id = _incoming_request_id(request)
    request.state.correlation_id = request_id
    response = await call_next(request)
    response.headers["X-Correlation-ID"] = request_id
    response.headers["X-Request-ID"] = request_id
    logger.info("%s %s %s %s", request_id, request.method, request.url.path, response.status_code)
    return response


@app.get("/health", response_model=APIResponse[dict])
def health(request: Request) -> APIResponse[dict]:
    return APIResponse(
        data={"status": "ok"},
        meta=ResponseMeta(
            timestamp=datetime.now(timezone.utc),
            correlation_id=request.state.correlation_id,
        ),
    )

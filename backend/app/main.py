import logging
import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.orders import router
from app.config import cors_origins
from app.core.handlers import register_exception_handlers
from app.users.service import seed_lab_users
from app.database import engine, init_models
from app.schemas.response import APIResponse, ResponseMeta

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
    expose_headers=["ETag", "X-Correlation-ID", "X-Request-ID", "Idempotency-Status"],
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

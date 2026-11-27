import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request

from app.api.orders import router
from app.core.handlers import register_exception_handlers
from app.database import engine, init_models
from app.schemas.response import APIResponse, ResponseMeta

_CORRELATION = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_models()
    yield
    await engine.dispose()


app = FastAPI(title="Pharma Enterprise API", lifespan=lifespan)
register_exception_handlers(app)
app.include_router(router)


@app.middleware("http")
async def correlation_middleware(request: Request, call_next):
    raw = request.headers.get("x-correlation-id", "")
    request.state.correlation_id = raw if _CORRELATION.fullmatch(raw) else str(uuid.uuid4())
    response = await call_next(request)
    response.headers["X-Correlation-ID"] = request.state.correlation_id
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

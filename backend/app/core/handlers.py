import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.exceptions import PharmaError
from app.core.responses import problem
from app.schemas.response import InvalidParam

logger = logging.getLogger("pharma.api")


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(PharmaError)
    async def pharma_error_handler(request: Request, exc: PharmaError):
        return problem(
            request,
            status_code=exc.status_code,
            code=exc.code,
            title=exc.title,
            detail=exc.detail,
            type_slug=exc.type_slug,
            instance=exc.instance,
            invalid_params=exc.invalid_params,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError):
        params = [
            InvalidParam(
                name=" -> ".join(str(part) for part in err["loc"]),
                reason=err["msg"],
            )
            for err in exc.errors()
        ]
        return problem(
            request,
            status_code=422,
            code="1000-VAL",
            title="La petición no cumple el contrato",
            detail="Los datos enviados no cumplen el esquema de la API.",
            type_slug="validation-error",
            invalid_params=params,
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_handler(request: Request, exc: StarletteHTTPException):
        titles = {
            401: "No autenticado",
            403: "No autorizado",
            404: "No encontrado",
            405: "Método no permitido",
        }
        title = titles.get(exc.status_code, "La petición no se pudo completar")
        detail = exc.detail if isinstance(exc.detail, str) else title
        slug = "not-found" if exc.status_code == 404 else "http-error"
        code = "1000-404" if exc.status_code == 404 else f"1000-{exc.status_code}"
        return problem(
            request,
            status_code=exc.status_code,
            code=code,
            title=title,
            detail=detail,
            type_slug=slug,
        )

    @app.exception_handler(Exception)
    async def unhandled_handler(request: Request, exc: Exception):
        logger.exception("unhandled error correlation_id=%s", getattr(request.state, "correlation_id", ""))
        return problem(
            request,
            status_code=500,
            code="1000-500",
            title="Error interno",
            detail="No se pudo completar la operación.",
            type_slug="internal-error",
        )

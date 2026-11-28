import asyncio
import logging
import ssl
from uuid import uuid4
from uuid import UUID

from celery import Celery

from app.adapters.sap_adapter import SAPAdapter, SAPTransientError, SAPValidationError
from app.config import REDIS_URL, SAP_MAX_RETRIES, SAP_RETRY_BASE
from app.services.outbox import _audit, _attempt, _fail

logger = logging.getLogger("celery")
celery_app = Celery("pharma", broker=REDIS_URL, backend=REDIS_URL)
_celery_conf = {
    "task_acks_late": True,
    "task_reject_on_worker_lost": True,
    "broker_connection_retry_on_startup": True,
    "broker_connection_timeout": 2,
}
if REDIS_URL.startswith("rediss://"):
    _ssl = {"ssl_cert_reqs": ssl.CERT_REQUIRED}
    _celery_conf["broker_use_ssl"] = _ssl
    _celery_conf["redis_backend_use_ssl"] = _ssl
celery_app.conf.update(_celery_conf)


async def _run_once(outbox_id: UUID, correlation_id: str) -> None:
    logger.info("outbox %s request_id=%s", outbox_id, correlation_id)
    await _attempt(outbox_id, SAPAdapter(), correlation_id)


@celery_app.task(bind=True, name="outbox.process", max_retries=SAP_MAX_RETRIES)
def process_outbox_event(self, outbox_id: str, correlation_id: str | None = None) -> None:
    parsed = UUID(outbox_id)
    request_id = correlation_id or str(uuid4())
    try:
        asyncio.run(_run_once(parsed, request_id))
    except SAPValidationError as exc:
        logger.info("outbox %s request_id=%s failed %s", parsed, request_id, exc.status_code)
        asyncio.run(_fail(parsed, status_code=exc.status_code, detail=str(exc)))
    except SAPTransientError as exc:
        logger.info("outbox %s request_id=%s retry %s", parsed, request_id, exc.status_code)
        asyncio.run(
            _audit(
                parsed,
                action="SAP_RETRY",
                new_state={"attempt": self.request.retries + 1, "status_code": exc.status_code},
            )
        )
        if self.request.retries >= self.max_retries:
            asyncio.run(_fail(parsed, status_code=exc.status_code, detail=str(exc)))
            return
        raise self.retry(exc=exc, countdown=SAP_RETRY_BASE ** (self.request.retries + 1)) from exc

import asyncio
from uuid import uuid4
from uuid import UUID

from celery import Celery

from app.adapters.sap_adapter import SAPAdapter, SAPTransientError, SAPValidationError
from app.config import REDIS_URL, SAP_MAX_RETRIES, SAP_RETRY_BASE
from app.services.outbox import _audit, _attempt, _fail

celery_app = Celery("pharma", broker=REDIS_URL, backend=REDIS_URL)
celery_app.conf.update(
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    broker_connection_retry_on_startup=True,
    broker_connection_timeout=2,
)


async def _run_once(outbox_id: UUID) -> None:
    await _attempt(outbox_id, SAPAdapter(), str(uuid4()))


@celery_app.task(bind=True, name="outbox.process", max_retries=SAP_MAX_RETRIES)
def process_outbox_event(self, outbox_id: str) -> None:
    parsed = UUID(outbox_id)
    try:
        asyncio.run(_run_once(parsed))
    except SAPValidationError as exc:
        asyncio.run(_fail(parsed, status_code=exc.status_code, detail=str(exc)))
    except SAPTransientError as exc:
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

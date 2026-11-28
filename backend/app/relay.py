import logging
from uuid import UUID

logger = logging.getLogger("uvicorn.error")


def enqueue_outbox(outbox_id: UUID, correlation_id: str | None = None) -> None:
    try:
        from app.worker import process_outbox_event

        process_outbox_event.delay(str(outbox_id), correlation_id)
        logger.info("enqueued outbox %s request_id=%s", outbox_id, correlation_id)
    except Exception:
        logger.warning("outbox %s request_id=%s stays in postgres until the worker relays it", outbox_id, correlation_id)

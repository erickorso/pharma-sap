import logging
from uuid import UUID

logger = logging.getLogger("pharma.relay")


def enqueue_outbox(outbox_id: UUID) -> None:
    try:
        from app.worker import process_outbox_event

        process_outbox_event.delay(str(outbox_id))
    except Exception:
        logger.warning("outbox %s stays in postgres until the worker relays it", outbox_id)

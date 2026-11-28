from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import DATABASE_URL, engine_connect_args

engine = create_async_engine(DATABASE_URL, echo=False, connect_args=engine_connect_args(DATABASE_URL))
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncIterator[AsyncSession]:
    session = AsyncSessionLocal()
    try:
        yield session
    except Exception:
        await session.rollback()
        raise
    finally:
        await session.close()


_SCHEMA_SQL = """
ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS request_hash varchar(64);
UPDATE idempotency_records SET request_hash = repeat('0', 64) WHERE request_hash IS NULL;
ALTER TABLE idempotency_records ALTER COLUMN request_hash SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'idempotency_status_chk') THEN
        ALTER TABLE idempotency_records
            ADD CONSTRAINT idempotency_status_chk
            CHECK (status IN ('PROCESSING', 'COMPLETED', 'FAILED'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pharma_order_status_chk') THEN
        ALTER TABLE pharma_orders
            ADD CONSTRAINT pharma_order_status_chk
            CHECK (status IN (
                'CREATION_PENDING', 'IN_TRANSFER', 'TRANSFER_SUCCESSFUL',
                'TRANSFER_FAILED', 'TRANSFER_ON_HOLD'
            ));
    END IF;
END $$;

CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_no_mutation ON audit_logs;
CREATE TRIGGER audit_logs_no_mutation
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();

CREATE INDEX IF NOT EXISTS ix_audit_logs_entity ON audit_logs (entity_name, entity_id);
CREATE INDEX IF NOT EXISTS ix_order_outbox_pending ON order_outbox (created_at) WHERE published_at IS NULL;
"""


async def init_models() -> None:
    import app.models.models  # noqa: F401
    import app.users.models  # noqa: F401

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
        raw = await connection.get_raw_connection()
        await raw.driver_connection.execute(_SCHEMA_SQL)

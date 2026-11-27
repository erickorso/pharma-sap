import asyncio
import json
import logging

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.config import REDIS_URL

logger = logging.getLogger("pharma.idempotency")
_PREFIX = "idempo:"
_client: Redis | None = None
_loop: asyncio.AbstractEventLoop | None = None


async def _redis() -> Redis | None:
    global _client, _loop
    loop = asyncio.get_running_loop()
    if _client is not None and _loop is loop:
        return _client
    _client = None
    try:
        client = Redis.from_url(
            REDIS_URL,
            socket_connect_timeout=0.2,
            socket_timeout=0.2,
            decode_responses=True,
        )
        await client.ping()
    except RedisError:
        return None
    _client = client
    _loop = loop
    return client


async def claim(key: str, request_hash: str) -> tuple[str, dict | None]:
    client = await _redis()
    if client is None:
        return "bypass", None
    name = f"{_PREFIX}{key}"
    body = json.dumps({"status": "PROCESSING", "hash": request_hash})
    try:
        if await client.set(name, body, nx=True):
            return "owned", None
        raw = await client.get(name)
        if not raw:
            return "bypass", None
        return "hit", json.loads(raw)
    except RedisError:
        logger.warning("redis idempotency bypass for %s", key)
        return "bypass", None


async def remember(
    key: str,
    *,
    status: str,
    request_hash: str,
    response_status: int | None = None,
    response_payload: dict | None = None,
) -> None:
    client = await _redis()
    if client is None:
        return
    body = json.dumps(
        {
            "status": status,
            "hash": request_hash,
            "response_status": response_status,
            "response_payload": response_payload,
        }
    )
    try:
        await client.set(f"{_PREFIX}{key}", body)
    except RedisError:
        logger.warning("redis idempotency remember failed for %s", key)


async def release(key: str) -> None:
    client = await _redis()
    if client is None:
        return
    try:
        await client.delete(f"{_PREFIX}{key}")
    except RedisError:
        logger.warning("redis idempotency release failed for %s", key)

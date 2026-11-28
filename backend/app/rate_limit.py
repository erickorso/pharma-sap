import logging
import asyncio

import jwt
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.config import JWT_SECRET, REDIS_URL

logger = logging.getLogger("pharma.ratelimit")
_WINDOW_SECONDS = 60
_client: Redis | None = None
_loop: asyncio.AbstractEventLoop | None = None
_SCRIPT = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
"""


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
        logger.warning("redis rate limit unavailable, failing open")
        return None
    _client = client
    _loop = loop
    return client


async def hit(bucket: str, limit: int) -> tuple[bool, int]:
    client = await _redis()
    if client is None:
        return True, 0
    try:
        current, ttl = await client.eval(_SCRIPT, 1, f"rl:{bucket}", _WINDOW_SECONDS)
    except RedisError:
        logger.warning("redis rate limit failed for %s, failing open", bucket)
        return True, 0
    allowed = int(current) <= limit
    return allowed, int(ttl)


def subject_from_bearer(header: str) -> str | None:
    if not header.lower().startswith("bearer "):
        return None
    try:
        payload = jwt.decode(header[7:].strip(), JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    subject = payload.get("sub")
    if not isinstance(subject, str) or not subject:
        return None
    return subject[:200]

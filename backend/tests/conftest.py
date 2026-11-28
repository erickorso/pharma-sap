import os

import pytest
from redis import Redis
from redis.exceptions import RedisError


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    url = os.environ.get("REDIS_URL", "")
    if not url:
        yield
        return
    try:
        client = Redis.from_url(url, socket_connect_timeout=0.2, socket_timeout=0.2)
        for key in client.scan_iter("rl:*"):
            client.delete(key)
    except RedisError:
        pass
    yield

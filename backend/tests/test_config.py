import os

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+asyncpg://pharma:pharma123@localhost:5432/pharma_db",
)
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")

import pytest

from app.config import normalize_database_url, required_env


def test_neon_url_is_asyncpg_with_ssl() -> None:
    raw = "postgresql://u:p@ep-x.aws.neon.tech/pharma?sslmode=require&channel_binding=require"
    url = normalize_database_url(raw)
    assert url.startswith("postgresql+asyncpg://u:p@ep-x.aws.neon.tech/pharma?")
    assert "ssl=require" in url
    assert "sslmode" not in url
    assert "channel_binding" not in url


def test_required_env_rejects_blank(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(RuntimeError, match="DATABASE_URL is required"):
        required_env("DATABASE_URL")

from app.config import normalize_database_url


def test_neon_url_is_asyncpg_with_ssl() -> None:
    raw = "postgresql://u:p@ep-x.aws.neon.tech/pharma?sslmode=require&channel_binding=require"
    url = normalize_database_url(raw)
    assert url.startswith("postgresql+asyncpg://u:p@ep-x.aws.neon.tech/pharma?")
    assert "ssl=require" in url
    assert "sslmode" not in url
    assert "channel_binding" not in url

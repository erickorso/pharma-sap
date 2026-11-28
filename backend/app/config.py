import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit


def _load_dotenv() -> None:
    roots = (Path(__file__).resolve().parents[2], Path(__file__).resolve().parents[1])
    for root in roots:
        for name in (".env", ".env.local"):
            path = root / name
            if not path.is_file():
                continue
            _apply_env_file(path)


def _apply_env_file(path: Path) -> None:
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def required_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"{name} is required. There is no localhost fallback.")
    return value


def normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]
    parts = urlsplit(url)
    query: list[tuple[str, str]] = []
    for key, value in parse_qsl(parts.query, keep_blank_values=True):
        if key == "sslmode":
            query.append(("ssl", "require" if value != "disable" else "disable"))
            continue
        if key == "channel_binding":
            continue
        query.append((key, value))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


_load_dotenv()
DATABASE_URL = normalize_database_url(required_env("DATABASE_URL"))
REDIS_URL = required_env("REDIS_URL")
SAP_BASE_URL = os.getenv(
    "SAP_BASE_URL",
    "http://127.0.0.1:8080/salesordermanagement/v3",
)
SAP_MAX_RETRIES = int(os.getenv("SAP_MAX_RETRIES", "3"))
SAP_RETRY_BASE = float(os.getenv("SAP_RETRY_BASE", "2"))
JWT_SECRET = required_env("JWT_SECRET")
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
ROLE_REQUEST_TO = os.getenv("ROLE_REQUEST_TO", "erickorso@gmail.com")


def engine_connect_args(url: str) -> dict[str, int]:
    if "-pooler" in url:
        return {"statement_cache_size": 0}
    return {}


def cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    return [item.strip() for item in raw.split(",") if item.strip()]


def sap_authorization() -> str:
    raw = os.getenv("SAP_MOCK_TOKEN") or os.getenv("SAP_AUTH_TOKEN") or "dev"
    if raw.lower().startswith("bearer "):
        return raw
    return f"Bearer {raw}"

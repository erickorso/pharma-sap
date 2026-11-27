import os

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+asyncpg://pharma:pharma123@localhost:5432/pharma_db",
)
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
SAP_BASE_URL = os.getenv(
    "SAP_BASE_URL",
    "http://localhost:8080/salesordermanagement/v3",
)
SAP_MAX_RETRIES = int(os.getenv("SAP_MAX_RETRIES", "3"))
SAP_RETRY_BASE = float(os.getenv("SAP_RETRY_BASE", "2"))


def sap_authorization() -> str:
    raw = os.getenv("SAP_MOCK_TOKEN") or os.getenv("SAP_AUTH_TOKEN") or "dev"
    if raw.lower().startswith("bearer "):
        return raw
    return f"Bearer {raw}"

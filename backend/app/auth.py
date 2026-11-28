from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import JWT_SECRET
from app.core.exceptions import PharmaError

_bearer = HTTPBearer(auto_error=False)
_TTL = timedelta(hours=24)


def issue_token(username: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"sub": username, "role": role, "exp": now + _TTL},
        JWT_SECRET,
        algorithm="HS256",
    )


def require_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict[str, str]:
    if credentials is None:
        raise PharmaError(
            status_code=401,
            code="1000-401",
            title="No autenticado",
            detail="Falta el Bearer token.",
            type_slug="unauthorized",
        )
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise PharmaError(
            status_code=401,
            code="1000-401",
            title="No autenticado",
            detail="El Bearer token no es válido.",
            type_slug="unauthorized",
        ) from None
    username = payload.get("sub")
    role = payload.get("role")
    if not isinstance(username, str) or not isinstance(role, str):
        raise PharmaError(
            status_code=401,
            code="1000-401",
            title="No autenticado",
            detail="El Bearer token no es válido.",
            type_slug="unauthorized",
        )
    return {"username": username, "role": role}

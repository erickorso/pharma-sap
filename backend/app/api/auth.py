import asyncio
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import issue_token, require_user
from app.core.exceptions import PharmaError
from app.core.responses import ok
from app.database import get_db
from app.users.models import User
from app.users.service import authenticate, register_user, request_role, send_role_mail

router = APIRouter()
RoleName = Literal["OPERATOR", "AUDITOR"]


class LoginBody(BaseModel):
    username: str
    password: str


class RegisterBody(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=100)
    name: str = Field(min_length=1, max_length=100)


class RoleRequestBody(BaseModel):
    role: RoleName


def _token_payload(user: User) -> dict[str, str]:
    return {
        "access_token": issue_token(user.email, user.role),
        "token_type": "bearer",
        "role": user.role,
        "name": user.name,
    }


@router.post("/auth/register")
async def register(
    request: Request,
    body: RegisterBody,
    session: Annotated[AsyncSession, Depends(get_db)],
) -> JSONResponse:
    user = await register_user(session, email=body.email, name=body.name, password=body.password)
    return ok(request, _token_payload(user))


@router.post("/auth/token")
async def login(
    request: Request,
    body: LoginBody,
    session: Annotated[AsyncSession, Depends(get_db)],
) -> JSONResponse:
    user = await authenticate(session, body.username, body.password)
    if user is None:
        raise PharmaError(
            status_code=401,
            code="1000-401",
            title="No autenticado",
            detail="Credenciales incorrectas.",
            type_slug="unauthorized",
        )
    return ok(request, _token_payload(user))


@router.post("/auth/role-requests")
async def request_role_change(
    request: Request,
    body: RoleRequestBody,
    session: Annotated[AsyncSession, Depends(get_db)],
    actor: Annotated[dict[str, str], Depends(require_user)],
) -> JSONResponse:
    row = await request_role(session, email=actor["username"], role=body.role)
    await asyncio.to_thread(
        send_role_mail,
        email=row.email,
        current_role=row.current_role,
        requested_role=row.requested_role,
        request_id=str(row.id),
    )
    return ok(
        request,
        {"request_id": str(row.id), "status": row.status, "sent_to": "erickorso@gmail.com"},
    )

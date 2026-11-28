import hashlib
import hmac
import secrets
import smtplib
from email.message import EmailMessage

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import ROLE_REQUEST_TO, SMTP_HOST, SMTP_PASSWORD, SMTP_PORT, SMTP_USER
from app.core.exceptions import PharmaError
from app.database import AsyncSessionLocal
from app.users.models import RoleRequest, User

_ROUNDS = 600_000
SEED_USERS = (
    {"email": "operador@pharma.com", "name": "Carlos Operador", "role": "OPERATOR", "password": "pharma123"},
    {"email": "auditor@pharma.com", "name": "Ana Auditora", "role": "AUDITOR", "password": "pharma123"},
)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), _ROUNDS).hex()
    return f"pbkdf2_sha256${_ROUNDS}${salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, rounds, salt, digest = stored.split("$", 3)
    except ValueError:
        return False
    if scheme != "pbkdf2_sha256":
        return False
    check = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(rounds)).hex()
    return hmac.compare_digest(check, digest)


async def find_user(session: AsyncSession, email: str) -> User | None:
    return await session.scalar(select(User).where(User.email == email.strip().lower()))


async def authenticate(session: AsyncSession, email: str, password: str) -> User | None:
    user = await find_user(session, email)
    if user is None or not verify_password(password, user.password_hash):
        return None
    return user


async def register_user(session: AsyncSession, *, email: str, name: str, password: str) -> User:
    normalized = email.strip().lower()
    if await find_user(session, normalized) is not None:
        raise PharmaError(
            status_code=409,
            code="1001-409",
            title="La cuenta ya existe",
            detail="Ese email ya tiene una cuenta.",
            type_slug="account-exists",
        )
    user = User(email=normalized, name=name.strip(), role="AUDITOR", password_hash=hash_password(password))
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def seed_lab_users() -> None:
    async with AsyncSessionLocal() as session:
        for item in SEED_USERS:
            if await find_user(session, item["email"]) is not None:
                continue
            session.add(
                User(
                    email=item["email"],
                    name=item["name"],
                    role=item["role"],
                    password_hash=hash_password(item["password"]),
                )
            )
        await session.commit()


def send_role_mail(*, email: str, current_role: str, requested_role: str, request_id: str) -> None:
    if not SMTP_HOST or not SMTP_USER or not SMTP_PASSWORD:
        raise PharmaError(
            status_code=503,
            code="1000-503",
            title="Correo no configurado",
            detail="La solicitud quedó guardada. Falta SMTP para avisar a erickorso@gmail.com.",
            type_slug="mail-unavailable",
        )
    message = EmailMessage()
    message["Subject"] = f"Pharma SAP role request: {email} -> {requested_role}"
    message["From"] = SMTP_USER
    message["To"] = ROLE_REQUEST_TO
    message.set_content(
        "\n".join(
            [
                "Role change request",
                f"Request: {request_id}",
                f"User: {email}",
                f"Current role: {current_role}",
                f"Requested role: {requested_role}",
                "",
                "Apply with:",
                f"UPDATE users SET role = '{requested_role}' WHERE email = '{email}';",
                f"UPDATE role_requests SET status = 'APPLIED' WHERE id = '{request_id}';",
            ]
        )
    )
    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as smtp:
            smtp.starttls()
            smtp.login(SMTP_USER, SMTP_PASSWORD)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise PharmaError(
            status_code=502,
            code="1000-502",
            title="El correo no salió",
            detail="La solicitud quedó guardada. El envío a erickorso@gmail.com falló.",
            type_slug="mail-failed",
        ) from exc


async def request_role(session: AsyncSession, *, email: str, role: str) -> RoleRequest:
    user = await find_user(session, email)
    if user is None:
        raise PharmaError(
            status_code=401,
            code="1000-401",
            title="No autenticado",
            detail="La cuenta ya no existe.",
            type_slug="unauthorized",
        )
    if role == user.role:
        raise PharmaError(
            status_code=409,
            code="1001-409",
            title="El rol no cambia",
            detail="Esa cuenta ya tiene ese rol.",
            type_slug="role-unchanged",
        )
    row = RoleRequest(
        user_id=user.id,
        email=user.email,
        current_role=user.role,
        requested_role=role,
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return row

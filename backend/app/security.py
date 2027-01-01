import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import closing
from .config import get_settings
from .database import get_db
from .models import LoginSession, User

bearer_scheme = HTTPBearer(auto_error=False)


# ---- Password hashing (bcrypt: salted and deliberately slow) ----

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


# ---- JWT ----

# What a short-lived token allows. It is never accepted as a login or for something else.
Step = Literal["password-reset", "delete-account", "keep-account"]
STEP_MINUTES = 15


def _password_mark(user: User) -> str:
    """Changes with the password, so tokens made before the change stop working (also a stolen one)."""
    key = get_settings().jwt_secret_key.encode()
    return hmac.new(key, f"password-mark:{user.hashed_password}".encode(), hashlib.sha256).hexdigest()[:24]


def _same_password(user: User, payload: dict) -> bool:
    return hmac.compare_digest(str(payload.get("pwd", "")).encode(), _password_mark(user).encode())


def create_access_token(user: User, sid: str = "") -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "pwd": _password_mark(user),
        "sid": sid,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def start_session(db: Session, user: User) -> str:
    """The token of a new login. Logins of this user on other devices and browsers stop working."""
    sid = secrets.token_hex(16)
    change = update(LoginSession).where(LoginSession.user_id == user.id).values(sid=sid).execution_options(synchronize_session=False)
    if not db.execute(change).rowcount:
        try:
            db.add(LoginSession(user_id=user.id, sid=sid))
            db.commit()
        except IntegrityError:  # two first logins at once: the later one counts
            db.rollback()
            db.execute(change)
    db.commit()
    return create_access_token(user, sid)


def end_sessions(db: Session, user: User) -> None:
    """Every login of this user stops working."""
    start_session(db, user)  # a new one that nobody gets


def create_step_token(user: User, step: Step) -> str:
    """Allows one next step after someone proved who they are. A new password makes it useless."""
    s = get_settings()
    payload = {"sub": str(user.id), "aud": step, "pwd": _password_mark(user),
               "exp": datetime.now(timezone.utc) + timedelta(minutes=STEP_MINUTES)}
    return jwt.encode(payload, s.jwt_secret_key, algorithm=s.jwt_algorithm)


def user_for_step(db: Session, token: str, step: Step) -> User | None:
    s = get_settings()
    try:
        payload = jwt.decode(token, s.jwt_secret_key, algorithms=[s.jwt_algorithm], audience=step)
        user = db.get(User, int(payload["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    return user if user and _same_password(user, payload) else None


OTHER_DEVICE = "You were logged out because someone logged in to your account on another device or browser."


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if creds is None:
        raise unauthorized

    settings = get_settings()
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise unauthorized

    user = db.get(User, user_id)
    if user is None or not _same_password(user, payload):
        raise unauthorized
    if closing.closes_at(db, user.id):  # also while it waits: only keeping the account is possible then
        unauthorized.detail = closing.CLOSED if closing.is_closed(db, user.id) else closing.WAITING
        raise unauthorized
    # No row = has not logged in since this rule exists, so the login they have still counts
    session = db.get(LoginSession, user.id, populate_existing=True)
    if session and session.sid != payload.get("sid"):
        unauthorized.detail = OTHER_DEVICE
        raise unauthorized
    return user


def require_role(role: str):
    def _dep(user: User = Depends(get_current_user)) -> User:
        if user.role != role:
            label = "partner" if role == "partner" else "traveller"
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This area is for {label} accounts only.",
            )
        return user
    return _dep


require_traveller = require_role("traveller")
require_partner = require_role("partner")

"""Six-digit codes that prove someone owns an email address, for signing up, a forgotten password,
closing an account and keeping it after all.

When signing up, the account is made only after the code is right, so nothing about the person is stored before that.
Without SMTP settings that check is off and accounts are made at once.
"""

import hashlib
import hmac
import math
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from . import mailer
from .config import get_settings
from .models import EmailCode

Purpose = Literal["signup", "reset", "close", "reopen"]  # part of the hash, so a code only works for what it was sent for
RESEND_SECONDS = 60
WINDOW = timedelta(hours=1)
MAX_PER_EMAIL = 5  # codes per WINDOW, so nobody can flood a stranger's inbox
MAX_PER_IP = 20  # people can share an address (a home, a campus)
MAX_TRIES = 5  # wrong guesses per code


def _hash(email: str, code: str, purpose: Purpose) -> str:
    key = get_settings().jwt_secret_key.encode()
    return hmac.new(key, f"{purpose}-code:{email}:{code}".encode(), hashlib.sha256).hexdigest()


def send(db: Session, email: str, ip: str, purpose: Purpose = "signup") -> None:
    """Email a new code. Only the newest one works. 429 if too many were asked for."""
    minutes = get_settings().email_code_minutes
    now = datetime.now(timezone.utc)
    db.execute(delete(EmailCode).where(EmailCode.created_at <= now - max(WINDOW, timedelta(minutes=minutes))))
    code = f"{secrets.randbelow(1_000_000):06d}"
    row = EmailCode(email=email, ip=ip, code_hash=_hash(email, code, purpose), created_at=now)
    db.add(row)
    db.commit()  # saved before counting, so many requests at once cannot slip past

    wait = timedelta()
    for same, limit, window in (
        (EmailCode.email == email, 1, timedelta(seconds=RESEND_SECONDS)),
        (EmailCode.email == email, MAX_PER_EMAIL, WINDOW),
        (EmailCode.ip == ip, MAX_PER_IP, WINDOW),
    ):
        earlier = db.scalars(
            select(EmailCode.created_at)
            .where(same, EmailCode.id < row.id, EmailCode.created_at > now - window).order_by(EmailCode.id)
        ).all()
        if len(earlier) >= limit:
            frees = earlier[len(earlier) - limit]
            frees = frees if frees.tzinfo else frees.replace(tzinfo=timezone.utc)
            wait = max(wait, frees + window - now)
    if wait:
        db.delete(row)  # the code sent before keeps working
        db.commit()
        seconds = max(1, math.ceil(wait.total_seconds()))
        text = f"{seconds} seconds" if seconds <= 60 else f"{math.ceil(seconds / 60)} minutes"
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, f"Too many codes requested. Try again in {text}.",
            headers={"Retry-After": str(seconds)},
        )

    try:
        mailer.send_code(email, code, minutes, purpose)
    except mailer.AddressRefused:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "We could not send an email to this address. Please check it.")
    except mailer.MailError:
        db.delete(row)  # our problem, so it does not count
        db.commit()
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "We could not send the email right now. Please try again in a few minutes.")


def check(db: Session, email: str, code: str | None, purpose: Purpose = "signup") -> None:
    """400 unless this is the newest code for the address. Every try is counted before it is compared."""
    since = datetime.now(timezone.utc) - timedelta(minutes=get_settings().email_code_minutes)
    row = db.scalar(select(EmailCode).where(EmailCode.email == email).order_by(EmailCode.id.desc()).limit(1))
    if not code:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter the code we sent to your email.")
    counted = row and db.execute(
        update(EmailCode)
        .where(EmailCode.id == row.id, EmailCode.created_at > since, EmailCode.tries < MAX_TRIES)
        .values(tries=EmailCode.tries + 1).execution_options(synchronize_session=False)
    ).rowcount
    db.commit()
    if not counted:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This code no longer works. Please ask for a new one.")
    if not hmac.compare_digest(row.code_hash, _hash(email, code, purpose)):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code is not right. Check the email and try again.")


def forget(db: Session, email: str) -> None:
    """The code did its job, so this address has no open codes. The caller commits."""
    db.execute(delete(EmailCode).where(EmailCode.email == email))

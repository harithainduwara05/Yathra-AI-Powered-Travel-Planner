"""Limits that protect accounts and the Gemini quota: failed logins, and chat messages a day.

Counted in the database, so they survive a restart and are shared by all server processes.
The numbers come from backend/.env.
"""

import math
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import get_settings
from .dates import today
from .models import ChatUsage, LoginAttempt

# People can share an address (a home, a campus), so it gets more tries than one account does
ATTEMPTS_PER_IP = 4


# ---------- Login ----------

def start_login(db: Session, email: str, ip: str) -> None:
    """Count this attempt before the password is checked, so many at once cannot slip past. 429 if there were too many."""
    s = get_settings()
    now = datetime.now(timezone.utc)
    window = timedelta(minutes=s.login_lock_minutes)
    db.execute(delete(LoginAttempt).where(LoginAttempt.created_at <= now - window))
    attempt = LoginAttempt(email=email, ip=ip, created_at=now)
    db.add(attempt)
    db.commit()

    wait = timedelta()
    for same, limit in (
        ((LoginAttempt.ip == ip, LoginAttempt.email == email), s.login_max_attempts),
        ((LoginAttempt.ip == ip,), s.login_max_attempts * ATTEMPTS_PER_IP),
    ):
        earlier = db.scalars(
            select(LoginAttempt.created_at).where(*same, LoginAttempt.id < attempt.id).order_by(LoginAttempt.id)
        ).all()
        if len(earlier) >= limit:
            frees = earlier[len(earlier) - limit]  # once this one is old enough, there is room again
            frees = frees if frees.tzinfo else frees.replace(tzinfo=timezone.utc)
            wait = max(wait, frees + window - now)
    if wait:
        db.delete(attempt)  # trying while locked does not make the lock longer
        db.commit()
        minutes = max(1, math.ceil(wait.total_seconds() / 60))
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many failed logins. Try again in {minutes} minute{'s' if minutes > 1 else ''}.",
            headers={"Retry-After": str(max(1, math.ceil(wait.total_seconds())))},
        )


def login_succeeded(db: Session, email: str, ip: str) -> None:
    """Only failures count: forget this person's earlier typos."""
    db.execute(delete(LoginAttempt).where(LoginAttempt.email == email, LoginAttempt.ip == ip))
    db.commit()


def forget_logins(db: Session, email: str) -> None:
    """The owner set a new password, so earlier failures must not keep them out. The caller commits."""
    db.execute(delete(LoginAttempt).where(LoginAttempt.email == email))


# ---------- Chat (the messages start again at midnight in Sri Lanka) ----------

def chat_usage(db: Session, user_id: int) -> dict:
    limit = get_settings().chat_daily_limit
    if limit <= 0:
        return {"limit": None, "left": None}  # no limit
    used = db.scalar(select(ChatUsage.messages).where(ChatUsage.user_id == user_id, ChatUsage.day == today())) or 0
    return {"limit": limit, "left": max(0, limit - used)}


def use_chat_message(db: Session, user_id: int) -> date:
    """Take one message from today's allowance, or 429. One UPDATE, so two at once cannot both take the last."""
    limit, day = get_settings().chat_daily_limit, today()
    take = update(ChatUsage).where(ChatUsage.user_id == user_id, ChatUsage.day == day)
    if limit > 0:
        take = take.where(ChatUsage.messages < limit)
    take = take.values(messages=ChatUsage.messages + 1).execution_options(synchronize_session=False)

    taken = db.execute(take).rowcount
    if not taken:
        try:
            db.add(ChatUsage(user_id=user_id, day=day, messages=1))
            db.commit()
            return day
        except IntegrityError:  # there is a row: used up, or another request just made it
            db.rollback()
            taken = db.execute(take).rowcount
    db.commit()
    if not taken:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"You have used all {limit} YATHRA AI messages for today. You can chat again after midnight.",
        )
    return day


def return_chat_message(db: Session, user_id: int, day: date) -> None:
    """The AI did not answer, so the message does not count."""
    db.rollback()
    db.execute(
        update(ChatUsage).where(ChatUsage.user_id == user_id, ChatUsage.day == day, ChatUsage.messages > 0)
        .values(messages=ChatUsage.messages - 1).execution_options(synchronize_session=False)
    )
    db.commit()

"""Limits that protect accounts and the Gemini quota: failed logins, and chat messages and trip plans a day.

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
from .models import ChatUsage, LoginAttempt, PlanUsage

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


# ---------- Chat messages and trip plans a day (both start again at midnight in Sri Lanka) ----------
# `count` is the column that counts: ChatUsage.messages or PlanUsage.plans

def _usage(db: Session, count, limit: int, user_id: int) -> dict:
    if limit <= 0:
        return {"limit": None, "left": None}  # no limit
    row = count.class_
    used = db.scalar(select(count).where(row.user_id == user_id, row.day == today())) or 0
    return {"limit": limit, "left": max(0, limit - used)}


def _take(db: Session, count, limit: int, user_id: int, used_up: str) -> date:
    """Take one from today's allowance, or 429. One UPDATE, so two at once cannot both take the last."""
    row, day = count.class_, today()
    take = update(row).where(row.user_id == user_id, row.day == day)
    if limit > 0:
        take = take.where(count < limit)
    take = take.values({count: count + 1}).execution_options(synchronize_session=False)

    taken = db.execute(take).rowcount
    if not taken:
        try:
            db.add(row(user_id=user_id, day=day, **{count.key: 1}))
            db.commit()
            return day
        except IntegrityError:  # there is a row: used up, or another request just made it
            db.rollback()
            taken = db.execute(take).rowcount
    db.commit()
    if not taken:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, used_up)
    return day


def _give_back(db: Session, count, user_id: int, day: date) -> None:
    row = count.class_
    db.rollback()
    db.execute(
        update(row).where(row.user_id == user_id, row.day == day, count > 0)
        .values({count: count - 1}).execution_options(synchronize_session=False)
    )
    db.commit()


def chat_usage(db: Session, user_id: int) -> dict:
    return _usage(db, ChatUsage.messages, get_settings().chat_daily_limit, user_id)


def use_chat_message(db: Session, user_id: int) -> date:
    limit = get_settings().chat_daily_limit
    return _take(db, ChatUsage.messages, limit, user_id,
                 f"You have used all {limit} YATHRA AI messages for today. You can chat again after midnight.")


def return_chat_message(db: Session, user_id: int, day: date) -> None:
    """The AI did not answer, so the message does not count."""
    _give_back(db, ChatUsage.messages, user_id, day)


def plan_usage(db: Session, user_id: int) -> dict:
    return _usage(db, PlanUsage.plans, get_settings().plan_daily_limit, user_id)


def use_plan(db: Session, user_id: int) -> date:
    limit = get_settings().plan_daily_limit
    return _take(db, PlanUsage.plans, limit, user_id,
                 f"You have made all {limit} trip plans for today. You can plan again after midnight.")


def return_plan(db: Session, user_id: int, day: date) -> None:
    """No plan was made, so it does not count."""
    _give_back(db, PlanUsage.plans, user_id, day)

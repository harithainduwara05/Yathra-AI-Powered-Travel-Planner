"""Deleting an account: asked for with a code from the email, done by the server after DAYS.

Asking ends every login. Until the DAYS are over, logging in only offers to keep the account (with another code).
After that nobody can log in any more. No data is removed from the tables; that is for the admins.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from . import mailer
from .config import get_settings
from .dates import SRI_LANKA
from .models import AccountClosure, User

DAYS = 10
CLOSED = "Your account has been deleted."
WAITING = "Your account is set to be deleted. Log in if you want to keep it."


def _aware(d: datetime) -> datetime:
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)  # SQLite drops the time zone


def closes_at(db: Session, user_id: int) -> datetime | None:
    """When the account is (or was) deleted; None when nobody asked for it."""
    row = db.get(AccountClosure, user_id, populate_existing=True)
    return row and _aware(row.closes_at)


def is_closed(db: Session, user_id: int) -> bool:
    """Decided by the clock, so it does not wait for the job below."""
    when = closes_at(db, user_id)
    return when is not None and when <= datetime.now(timezone.utc)


def _email(user: User, subject: str, text: str, facts: list[tuple[str, str]], button: tuple[str, str]) -> None:
    mailer.send_notice(user.email, subject, f"Hello {user.full_name},", text, facts, ("", ""),
                       (button[0], get_settings().site_url.rstrip("/") + button[1]))


def _day(d: datetime) -> str:
    d = _aware(d).astimezone(SRI_LANKA)
    return f"{d.day} {d:%B %Y, %H:%M}"


def request(db: Session, user: User) -> datetime:
    """Starts the DAYS. Asking again does not change the date."""
    row = db.get(AccountClosure, user.id)
    if row is None:
        now = datetime.now(timezone.utc)
        row = AccountClosure(user_id=user.id, requested_at=now, closes_at=now + timedelta(days=DAYS))
        db.add(row)
        db.commit()
        _email(user, "Your YATHRA account will be deleted",
               f"You asked to delete your account. You can change your mind for {DAYS} days: log in and choose "
               "\"Keep my account\". After that it cannot be undone.",
               [("Deleted on", _day(row.closes_at))], ("Log in to keep it", "/login"))
    return _aware(row.closes_at)


def undo(db: Session, user: User) -> bool:
    """False when it is too late, or nobody asked to close it."""
    done = db.execute(delete(AccountClosure).where(AccountClosure.user_id == user.id, AccountClosure.closes_at > datetime.now(timezone.utc))
                      .execution_options(synchronize_session=False)).rowcount
    db.commit()
    db.expire_all()
    if done:
        _email(user, "Your YATHRA account stays", "You chose to keep your account, so it will not be deleted.",
               [], ("Open YATHRA", "/dashboard"))
    return bool(done)


def finish(db: Session) -> None:
    """Marks accounts whose days are over and tells their owners. Runs every few minutes (jobs.py)."""
    ids = db.scalars(
        update(AccountClosure).where(AccountClosure.status == "waiting", AccountClosure.closes_at <= datetime.now(timezone.utc))
        .values(status="terminated").returning(AccountClosure.user_id).execution_options(synchronize_session=False)
    ).all()
    db.commit()
    for user in db.scalars(select(User).where(User.id.in_(ids))).all():
        _email(user, "Your YATHRA account has been deleted", "Your account has been deleted, as you asked. You can no longer log in to it.",
               [], ("Visit YATHRA", "/"))

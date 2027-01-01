"""Failed logins lock an account for a while; YATHRA AI answers a limited number of messages a day."""

import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""  # never send email from tests, whatever .env says
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

import bcrypt  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine, func, select, update  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import assistant, limits, security  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import ChatUsage, LoginAttempt, User  # noqa: E402
from app.routers import auth, chat  # noqa: E402
from app.schemas import UserCreate, UserLogin  # noqa: E402

GOOD, BAD = "Password123", "wrong-password"


class LimitTests(unittest.TestCase):
    def setUp(self):
        salt = bcrypt.gensalt(4)  # quick hashes: these tests log in dozens of times
        fast = patch.object(security.bcrypt, "gensalt", lambda: salt)
        fast.start()
        self.addCleanup(fast.stop)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.engine = create_engine(f"sqlite:///{Path(folder.name, 'test.db').as_posix()}")
        self.addCleanup(self.engine.dispose)
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.addCleanup(self.db.close)
        for name in ("a", "b"):
            auth.register(UserCreate(full_name="Test User", email=f"{name}@example.com", password=GOOD), db=self.db)
        self.user = self.db.scalar(select(User).where(User.email == "a@example.com"))
        settings = get_settings().model_copy(
            update={"login_max_attempts": 3, "login_lock_minutes": 15, "chat_daily_limit": 3})
        self.settings = settings
        p = patch.object(limits, "get_settings", lambda: settings)
        p.start()
        self.addCleanup(p.stop)

    def login(self, password=GOOD, email="a@example.com", ip="1.1.1.1", db=None):
        """The status code a login gets."""
        try:
            auth.login(UserLogin(email=email, password=password),
                       SimpleNamespace(client=SimpleNamespace(host=ip)), db=db or self.db)
            return 200
        except HTTPException as exc:
            self.error = exc
            return exc.status_code

    # ---- login ----

    def test_locks_after_too_many_wrong_passwords(self):
        self.assertEqual([self.login(BAD) for _ in range(4)], [401, 401, 401, 429])
        self.assertEqual(self.login(GOOD), 429)  # even the right one, or guessing could go on
        self.assertEqual(self.login(GOOD, email="A@Example.com"), 429)
        self.assertIn("15 minutes", self.error.detail)
        self.assertGreater(int(self.error.headers["Retry-After"]), 800)

    def test_others_are_not_locked_out(self):
        for _ in range(4):
            self.login(BAD)
        self.assertEqual(self.login(GOOD, ip="2.2.2.2"), 200)  # the owner, somewhere else
        self.assertEqual(self.login(GOOD, email="b@example.com"), 200)

    def test_lock_ends(self):
        for _ in range(4):
            self.login(BAD)
        self.db.execute(update(LoginAttempt).values(created_at=datetime.now(timezone.utc) - timedelta(minutes=16)))
        self.db.commit()
        self.assertEqual(self.login(GOOD), 200)

    def test_success_forgets_earlier_typos(self):
        for _ in range(3):
            self.assertEqual([self.login(BAD), self.login(BAD), self.login(GOOD)], [401, 401, 200])
        self.assertEqual(self.db.scalar(select(func.count(LoginAttempt.id))), 0)

    def test_one_address_trying_many_accounts(self):
        codes = [self.login(BAD, email=f"x{i}@example.com") for i in range(13)]
        self.assertEqual(codes, [401] * 12 + [429])
        self.assertEqual(self.login(GOOD, ip="2.2.2.2"), 200)

    # ---- chat ----

    def send(self, answer=None, user=None):
        def reply(*_):
            if isinstance(answer, Exception):
                raise answer
            return {"reply": "hi", "history": [], "actions": []}
        with patch.object(assistant, "chat", reply):
            return chat.answer(chat.ChatIn(message="hello"), user=user or self.user, db=self.db)

    def test_chat_stops_at_the_daily_limit(self):
        self.assertEqual([self.send()["usage"]["left"] for _ in range(3)], [2, 1, 0])
        with self.assertRaises(HTTPException) as e:
            self.send()
        self.assertEqual(e.exception.status_code, 429)
        other = self.db.scalar(select(User).where(User.email == "b@example.com"))
        self.assertEqual(self.send(user=other)["usage"]["left"], 2)

    def test_chat_starts_again_the_next_day(self):
        for _ in range(3):
            self.send()
        with patch.object(limits, "today", lambda: date.today() + timedelta(days=2)):
            self.assertEqual(self.send()["usage"]["left"], 2)

    def test_messages_without_an_answer_do_not_count(self):
        for problem in (assistant.AssistantUnavailable("busy"), KeyError("x")):
            with self.assertRaises((HTTPException, KeyError)):
                self.send(problem)
        self.assertEqual(limits.chat_usage(self.db, self.user.id), {"limit": 3, "left": 3})

    def test_limit_can_be_changed_or_switched_off(self):
        for _ in range(3):
            self.send()
        self.settings.chat_daily_limit = 5
        self.assertEqual(self.send()["usage"], {"limit": 5, "left": 1})
        self.settings.chat_daily_limit = 0
        self.assertEqual([self.send()["usage"]["left"] for _ in range(4)], [None] * 4)

    def test_many_at_once_cannot_pass_the_limit(self):
        def take(_):
            with Session(self.engine) as db:
                try:
                    limits.use_chat_message(db, self.user.id)
                    return 1
                except HTTPException:
                    return 0
        with ThreadPoolExecutor(8) as pool:
            self.assertEqual(sum(pool.map(take, range(16))), 3)
        self.assertEqual(self.db.scalar(select(ChatUsage.messages)), 3)


if __name__ == "__main__":
    unittest.main()

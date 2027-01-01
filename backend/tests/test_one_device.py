"""One login per person: a new one ends the one before."""

import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

import bcrypt  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.security import HTTPAuthorizationCredentials  # noqa: E402
from sqlalchemy import create_engine, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import security  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import LoginSession, User  # noqa: E402
from app.routers import auth, profile  # noqa: E402
from app.schemas import PasswordChange, UserCreate, UserLogin  # noqa: E402

REQUEST = SimpleNamespace(client=SimpleNamespace(host="1.1.1.1"))


class OneDeviceTests(unittest.TestCase):
    def setUp(self):
        salt = bcrypt.gensalt(4)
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
        self.first = self.register("a@example.com")

    def register(self, email):
        return auth.register(UserCreate(full_name="Test User", email=email, password="Password123"), db=self.db).access_token

    def login(self, email="a@example.com", db=None):
        return auth.login(UserLogin(email=email, password="Password123"), REQUEST, db=db or self.db).access_token

    def user(self, token):
        return security.get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token), db=self.db)

    def ended(self, token):
        with self.assertRaises(HTTPException) as e:
            self.user(token)
        self.assertEqual((e.exception.status_code, e.exception.detail), (401, security.OTHER_DEVICE))

    def test_a_new_login_ends_the_one_before(self):
        other = self.register("b@example.com")
        self.user(self.first)
        second = self.login()
        self.ended(self.first)
        self.user(second)
        third = self.login()
        self.ended(second)
        self.user(third)
        self.user(other)  # somebody else is not touched

    def test_changing_the_password_keeps_this_browser(self):
        new = profile.change_password(PasswordChange(current_password="Password123", new_password="Newpass123"),
                                      user=self.user(self.first), db=self.db).access_token
        self.user(new)
        with self.assertRaises(HTTPException):
            self.user(self.first)

    def test_logins_from_before_this_rule_still_work(self):
        self.db.delete(self.db.scalar(select(LoginSession)))
        self.db.commit()
        old = security.create_access_token(self.db.scalar(select(User)))
        self.user(old)
        self.login()
        self.ended(old)

    def test_many_first_logins_at_once_leave_one(self):
        self.db.delete(self.db.scalar(select(LoginSession)))
        self.db.commit()
        user = self.db.scalar(select(User))

        def start(_):
            with Session(self.engine, expire_on_commit=False) as db:
                return security.start_session(db, user)
        with ThreadPoolExecutor(6) as pool:
            tokens = list(pool.map(start, range(6)))
        works = 0
        for t in tokens:
            try:
                self.user(t)
                works += 1
            except HTTPException:
                pass
        self.assertEqual(works, 1)


if __name__ == "__main__":
    unittest.main()

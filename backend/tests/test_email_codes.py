"""Signing up with a code sent by email."""

import os
import smtplib
import unittest
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine, func, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import email_codes, mailer  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import EmailCode, User  # noqa: E402
from app.routers import auth  # noqa: E402
from app.schemas import EmailCodeIn, UserCreate  # noqa: E402


class EmailCodeTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        self.db = Session(engine, expire_on_commit=False)
        self.addCleanup(self.db.close)
        self.settings = get_settings().model_copy(update={
            "smtp_host": "smtp.test", "smtp_port": 587, "smtp_user": "yathra@example.com", "smtp_password": "pw",
            "smtp_from": "", "email_code_minutes": 10})
        for module in (auth, email_codes, mailer):
            self.patch(module, "get_settings", lambda: self.settings)
        self.smtp = self.patch(mailer.smtplib, "SMTP").return_value
        self.smtp.__enter__.return_value = self.smtp

    def patch(self, *args):
        p = patch.object(*args)
        self.addCleanup(p.stop)
        return p.start()

    def ask(self, email="new@example.com", ip="1.1.1.1"):
        """The code that was emailed."""
        res = auth.send_email_code(EmailCodeIn(email=email), SimpleNamespace(client=SimpleNamespace(host=ip)), db=self.db)
        self.assertTrue(res.required)
        return self.smtp.send_message.call_args.args[0]["Subject"].split()[0]

    def register(self, code, email="new@example.com"):
        return auth.register(UserCreate(full_name="New", email=email, password="password123", code=code), db=self.db)

    def fails(self, status, fn, *args, **kwargs):
        with self.assertRaises(HTTPException) as e:
            fn(*args, **kwargs)
        self.assertEqual(e.exception.status_code, status)
        return e.exception

    def age(self, **delta):
        for row in self.db.scalars(select(EmailCode)):
            row.created_at -= timedelta(**delta)
        self.db.commit()

    def wrong(self, code):
        return f"{(int(code) + 1) % 1_000_000:06d}"

    def test_right_code_makes_the_account_once(self):
        code = self.ask("New@Example.com")
        self.assertRegex(code, r"^\d{6}$")
        self.assertNotIn(code, self.db.scalar(select(EmailCode)).code_hash)
        self.assertEqual(self.register(code).user.email, "new@example.com")
        self.assertEqual(self.db.scalar(select(func.count(EmailCode.id))), 0)
        self.fails(409, self.register, code)
        self.fails(409, self.ask)

    def test_no_account_without_the_right_code(self):
        self.fails(400, self.register, "123456")  # none was sent
        code = self.ask()
        self.fails(400, self.register, None)
        self.fails(400, self.register, self.wrong(code))
        self.fails(400, self.register, code, email="other@example.com")
        self.assertEqual(self.db.scalar(select(func.count(User.id))), 0)
        self.register(code)

    def test_guessing_ends_the_code(self):
        code = self.ask()
        for _ in range(5):
            self.fails(400, self.register, self.wrong(code))
        self.assertIn("new one", self.fails(400, self.register, code).detail)

    def test_code_expires(self):
        code = self.ask()
        self.age(minutes=11)
        self.fails(400, self.register, code)

    def test_only_the_newest_code_works(self):
        old = self.ask()
        exc = self.fails(429, self.ask)
        self.assertLessEqual(int(exc.headers["Retry-After"]), 60)
        self.age(seconds=61)
        new = self.ask()
        if old != new:
            self.fails(400, self.register, old)
        self.register(new)

    def test_limits_per_hour(self):
        for _ in range(5):
            self.ask()
            self.age(seconds=61)
        self.fails(429, self.ask, ip="2.2.2.2")
        for i in range(15):
            self.ask(f"p{i}@example.com")
        self.fails(429, self.ask, "p99@example.com")
        self.ask("p99@example.com", ip="2.2.2.2")
        self.age(hours=1)
        self.ask()

    def test_email_service_problems(self):
        self.smtp.login.side_effect = smtplib.SMTPAuthenticationError(535, b"no")
        self.fails(503, self.ask)
        self.smtp.login.side_effect = None
        self.ask()  # the failed one did not count
        self.smtp.send_message.side_effect = smtplib.SMTPRecipientsRefused({"x@example.com": (550, b"unknown")})
        self.fails(400, self.ask, "x@example.com")

    def test_encrypted_before_login(self):
        self.ask()
        calls = [c[0] for c in self.smtp.method_calls]
        self.assertLess(calls.index("starttls"), calls.index("login"))

    def test_off_without_smtp(self):
        self.settings.smtp_host = ""
        res = auth.send_email_code(EmailCodeIn(email="new@example.com"), SimpleNamespace(client=None), db=self.db)
        self.assertFalse(res.required)
        self.register(None)
        self.smtp.send_message.assert_not_called()


if __name__ == "__main__":
    unittest.main()

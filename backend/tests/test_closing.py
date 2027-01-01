"""Closing an account: 10 days to change one's mind, then nobody gets in, and no data is lost."""

import os
import re
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

import bcrypt  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.security import HTTPAuthorizationCredentials  # noqa: E402
from sqlalchemy import create_engine, func, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import closing, email_codes, mailer, security  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.dates import today  # noqa: E402
from app.models import AccountClosure, EmailCode, EmailProof, Trip, User  # noqa: E402
from app.routers import auth, google_auth, profile  # noqa: E402
from app.schemas import AccountCode, EmailCodeIn, PasswordReset, UserLogin  # noqa: E402

REQUEST = SimpleNamespace(client=SimpleNamespace(host="1.1.1.1"))


class ClosingTests(unittest.TestCase):
    def setUp(self):
        mail = get_settings().model_copy(update={"smtp_host": "smtp.test", "smtp_user": "site@example.com", "smtp_from": ""})
        self.sent = []
        salt = bcrypt.gensalt(4)
        for p in (patch.object(security.bcrypt, "gensalt", lambda: salt), patch.object(mailer, "_send", self.sent.append),
                  patch.object(mailer._outbox, "submit", lambda fn, *a: fn(*a)),
                  *(patch.object(m, "get_settings", lambda: mail) for m in (mailer, email_codes, profile, auth))):
            p.start()
            self.addCleanup(p.stop)
        self.db = Session(create_engine("sqlite://"), autoflush=False, expire_on_commit=False)
        self.addCleanup(self.db.close)
        Base.metadata.create_all(self.db.get_bind())
        self.ann = User(full_name="Ann Lee", email="ann@example.com", role="traveller", hashed_password=security.hash_password("Password123"))
        self.db.add(self.ann)
        self.db.flush()
        self.db.add_all([EmailProof(user_id=self.ann.id, google_sub="g-1"),
                         Trip(user_id=self.ann.id, title="Trip", start_city="colombo", destinations=["ella"], start_date=today(), end_date=today(),
                              travelers=1, budget_lkr=1, interests=[], transport="mixed")])
        self.db.commit()
        self.token = self.login()

    def login(self):
        return auth.login(UserLogin(email="ann@example.com", password="Password123"), REQUEST, db=self.db).access_token

    def me(self):
        return security.get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=self.token), db=self.db)

    def code(self):
        profile.send_close_code(REQUEST, user=self.me(), db=self.db)
        return re.match(r"\d{6}", self.sent[-1]["Subject"]).group()

    def close(self):
        return profile.close_account(AccountCode(code=self.code()), user=self.me(), db=self.db).closes_at

    def fails(self, code, fn, *args, **kwargs):
        with self.assertRaises(HTTPException) as e:
            fn(*args, **kwargs)
        self.assertEqual(e.exception.status_code, code)
        return e.exception.detail

    def days_later(self, days):
        row = self.db.scalar(select(AccountClosure))
        row.closes_at = datetime.now(timezone.utc) + timedelta(days=10 - days)
        self.db.commit()

    def test_it_needs_the_right_code(self):
        self.fails(400, profile.close_account, AccountCode(), user=self.me(), db=self.db)
        code = self.code()
        self.fails(400, profile.close_account, AccountCode(code="000000" if code != "000000" else "111111"), user=self.me(), db=self.db)
        self.fails(400, profile.keep_account, AccountCode(code=code), user=self.me(), db=self.db)  # a code for something else
        self.assertIsNone(closing.closes_at(self.db, self.ann.id))

    def test_everything_works_for_ten_days_and_it_can_be_undone(self):
        when = self.close()
        self.assertAlmostEqual((when - datetime.now(timezone.utc)).total_seconds(), 10 * 86400, delta=60)
        self.assertEqual(self.sent[-1]["Subject"], "Your YATHRA account will be closed")
        self.days_later(9.9)
        closing.finish(self.db)
        self.token = self.login()
        self.assertIsNotNone(profile.get_profile(user=self.me(), db=self.db).closes_at)
        code = self.code()
        self.assertIn("keep your YATHRA account", self.sent[-1].get_body(("plain",)).get_content())
        self.assertIsNone(profile.keep_account(AccountCode(code=code), user=self.me(), db=self.db).closes_at)
        self.assertEqual(self.sent[-1]["Subject"], "Your YATHRA account stays open")
        self.assertIsNone(profile.get_profile(user=self.me(), db=self.db).closes_at)

    def test_after_ten_days_nobody_gets_in_and_nothing_is_removed(self):
        reset = security.create_reset_token(self.ann)
        user = self.me()
        self.close()
        undo = self.code()
        self.days_later(10)
        # by the clock alone, before the job ran
        self.assertEqual(self.fails(401, self.me), closing.CLOSED)
        self.assertEqual(self.fails(403, self.login), closing.CLOSED)
        self.fails(401, auth.login, UserLogin(email="ann@example.com", password="wrong"), REQUEST, db=self.db)  # says nothing to strangers
        self.fails(403, auth.forgot_password, EmailCodeIn(email="ann@example.com"), REQUEST, db=self.db)
        self.fails(403, auth.reset_password, PasswordReset(reset_token=reset, new_password="Newpass123"), db=self.db)
        person = {"sub": "g-1", "email": "ann@example.com", "name": "Ann"}
        self.assertEqual(google_auth.find_or_create(self.db, person, "traveller"), (None, "closed"))
        self.fails(409, profile.keep_account, AccountCode(code=undo), user=user, db=self.db)
        self.fails(409, auth.send_email_code, EmailCodeIn(email="ann@example.com"), REQUEST, db=self.db)

        before = len(self.sent)
        closing.finish(self.db)
        closing.finish(self.db)  # told once
        self.assertEqual([m["Subject"] for m in self.sent[before:]], ["Your YATHRA account is closed"])
        self.assertEqual(self.db.scalar(select(AccountClosure.status).execution_options(populate_existing=True)), "terminated")
        self.assertEqual([self.db.scalar(select(func.count()).select_from(m)) for m in (User, Trip, EmailProof)], [1, 1, 1])

    def test_asking_twice_keeps_the_first_date(self):
        first = self.close()
        self.assertEqual(closing.request(self.db, self.ann), first)
        self.assertEqual(self.db.scalar(select(func.count()).select_from(EmailCode)), 0)


if __name__ == "__main__":
    unittest.main()

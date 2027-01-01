"""Deleting an account: every login ends, 10 days to change one's mind, then nobody gets in, and no data is lost."""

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
from app.models import AccountClosure, EmailProof, Trip, User  # noqa: E402
from app.routers import auth, google_auth, profile  # noqa: E402
from app.schemas import AccountCode, DeleteToken, EmailCodeIn, KeepIn, KeepToken, PasswordReset, UserLogin  # noqa: E402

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

    def last_code(self):
        return re.match(r"\d{6}", self.sent[-1]["Subject"]).group()

    def delete_token(self):
        profile.send_delete_code(REQUEST, user=self.me(), db=self.db)
        return profile.verify_delete_code(AccountCode(code=self.last_code()), user=self.me(), db=self.db).delete_token

    def delete(self):
        return profile.delete_account(DeleteToken(delete_token=self.delete_token()), user=self.me(), db=self.db).closes_at

    def offer(self):
        """What logging in gives while the account waits."""
        return self.fails(409, self.login)

    def keep_code(self, token):
        auth.send_keep_code(KeepToken(keep_token=token), REQUEST, db=self.db)
        return self.last_code()

    def fails(self, code, fn, *args, **kwargs):
        with self.assertRaises(HTTPException) as e:
            fn(*args, **kwargs)
        self.assertEqual(e.exception.status_code, code)
        return e.exception.detail

    def days_later(self, days):
        row = self.db.scalar(select(AccountClosure))
        row.closes_at = datetime.now(timezone.utc) + timedelta(days=10 - days)
        self.db.commit()

    def test_the_code_alone_deletes_nothing(self):
        self.fails(400, profile.verify_delete_code, AccountCode(), user=self.me(), db=self.db)
        profile.send_delete_code(REQUEST, user=self.me(), db=self.db)
        code = self.last_code()
        self.fails(400, profile.verify_delete_code, AccountCode(code="000000" if code != "000000" else "111111"), user=self.me(), db=self.db)
        token = profile.verify_delete_code(AccountCode(code=code), user=self.me(), db=self.db).delete_token
        self.assertIsNone(closing.closes_at(self.db, self.ann.id))  # "keep my account" in the popup: nothing to undo
        self.me()
        self.login()

        ben = User(full_name="Ben Lee", email="ben@example.com", role="traveller", hashed_password="x")
        self.db.add(ben)
        self.db.commit()
        for bad, who in ((token, ben), (security.create_step_token(self.ann, "password-reset"), self.ann),
                         (security.create_step_token(self.ann, "keep-account"), self.ann), (self.token, self.ann)):
            self.fails(400, profile.delete_account, DeleteToken(delete_token=bad), user=who, db=self.db)

    def test_deleting_ends_every_login(self):
        old = security.create_access_token(self.ann)  # from before there was one login at a time
        when = self.delete()
        self.assertAlmostEqual((when - datetime.now(timezone.utc)).total_seconds(), 10 * 86400, delta=60)
        self.assertEqual(self.sent[-1]["Subject"], "Your YATHRA account will be deleted")
        self.assertEqual(self.fails(401, self.me), closing.WAITING)
        before, self.token = self.token, old
        self.fails(401, self.me)

        # Keeping the account does not bring the old logins back
        offer = self.offer()
        auth.keep_account(KeepIn(keep_token=offer["keep_token"], code=self.keep_code(offer["keep_token"])), db=self.db)
        for token in (before, old):
            self.token = token
            self.fails(401, self.me)

    def test_logging_in_offers_to_keep_it(self):
        self.delete()
        self.days_later(9.9)
        closing.finish(self.db)
        self.fails(401, auth.login, UserLogin(email="ann@example.com", password="wrong"), REQUEST, db=self.db)  # says nothing to strangers
        offer = self.offer()
        self.assertEqual((offer["email"], offer["message"]), ("ann@example.com", closing.WAITING))
        token = offer["keep_token"]
        self.assertEqual(auth.keep_offer(KeepToken(keep_token=token), db=self.db).email, "ann@example.com")
        self.token, mine = token, self.token
        self.fails(401, self.me)  # the offer is not a login
        self.token = mine

        code = self.keep_code(token)
        self.assertIn("keep your YATHRA account", self.sent[-1].get_body(("plain",)).get_content())
        self.fails(400, auth.keep_account, KeepIn(keep_token=token), db=self.db)
        self.fails(400, auth.keep_account, KeepIn(keep_token=mine, code=code), db=self.db)
        out = auth.keep_account(KeepIn(keep_token=token, code=code), db=self.db)
        self.token = out.access_token
        self.assertEqual(self.me().id, self.ann.id)
        self.assertEqual(self.sent[-1]["Subject"], "Your YATHRA account stays")
        self.fails(409, auth.keep_account, KeepIn(keep_token=token, code=code), db=self.db)  # works once
        self.token = self.login()
        self.me()

    def test_google_offers_it_too(self):
        self.delete()
        person = {"sub": "g-1", "email": "ann@example.com", "name": "Ann"}
        state = google_auth.jwt.encode({"aud": google_auth.STATE_AUDIENCE, "nonce": "n", "site": "http://s", "role": "traveller", "page": "/dashboard"},
                                       get_settings().jwt_secret_key, algorithm=get_settings().jwt_algorithm)
        request = SimpleNamespace(base_url="http://s/", cookies={google_auth.STATE_COOKIE: "n"})
        with patch.object(google_auth.google_login, "who", lambda *a: person):
            res = google_auth.callback(request, state=state, code="c", db=self.db)
            self.assertEqual(res.headers["location"], "http://s/login?google=keep")
            cookies = " ".join(v.decode() for k, v in res.raw_headers if k == b"set-cookie")
            self.assertNotIn("jp_token", cookies)
            token = re.search(r"jp_keep=([^;]+)", cookies).group(1)
            self.assertEqual(auth.keep_offer(KeepToken(keep_token=token), db=self.db).email, "ann@example.com")
            self.days_later(10)
            res = google_auth.callback(request, state=state, code="c", db=self.db)
            self.assertEqual(res.headers["location"], "http://s/login?google=closed")

    def test_after_ten_days_nobody_gets_in_and_nothing_is_removed(self):
        reset = security.create_step_token(self.ann, "password-reset")
        self.delete()
        token = self.offer()["keep_token"]
        code = self.keep_code(token)
        self.days_later(10)
        # by the clock alone, before the job ran
        self.assertEqual(self.fails(401, self.me), closing.CLOSED)
        self.assertEqual(self.fails(403, self.login), "Your account has been deleted.")
        self.fails(401, auth.login, UserLogin(email="ann@example.com", password="wrong"), REQUEST, db=self.db)
        self.fails(403, auth.keep_account, KeepIn(keep_token=token, code=code), db=self.db)
        self.fails(403, auth.send_keep_code, KeepToken(keep_token=token), REQUEST, db=self.db)
        self.fails(403, auth.forgot_password, EmailCodeIn(email="ann@example.com"), REQUEST, db=self.db)
        self.fails(403, auth.reset_password, PasswordReset(reset_token=reset, new_password="Newpass123"), db=self.db)
        self.fails(409, auth.send_email_code, EmailCodeIn(email="ann@example.com"), REQUEST, db=self.db)

        before = len(self.sent)
        closing.finish(self.db)
        closing.finish(self.db)  # told once
        self.assertEqual([m["Subject"] for m in self.sent[before:]], ["Your YATHRA account has been deleted"])
        self.assertEqual(self.db.scalar(select(AccountClosure.status).execution_options(populate_existing=True)), "terminated")
        self.assertEqual([self.db.scalar(select(func.count()).select_from(m)) for m in (User, Trip, EmailProof)], [1, 1, 1])

    def test_asking_twice_keeps_the_first_date(self):
        first = self.delete()
        self.assertEqual(closing.request(self.db, self.ann), first)


if __name__ == "__main__":
    unittest.main()

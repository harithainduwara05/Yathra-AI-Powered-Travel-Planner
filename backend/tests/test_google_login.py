"""Continue with Google: only the right answer from Google logs someone in, and only to their own account."""

import time
import unittest
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit

import test_email_codes  # sets the test environment first

import bcrypt
import jwt
from sqlalchemy import func, select

from app import google_login, security
from app.models import EmailProof, User
from app.routers import auth, google_auth
from app.schemas import UserCreate

SITE = "https://yathra.test"


class GoogleLoginTests(unittest.TestCase):
    patch = test_email_codes.EmailCodeTests.patch

    def setUp(self):
        test_email_codes.EmailCodeTests.setUp(self)
        salt = bcrypt.gensalt(4)
        self.patch(security.bcrypt, "gensalt", lambda: salt)
        self.settings.google_client_id, self.settings.google_client_secret = "our-id", "our-secret"
        self.settings.cors_origins = "http://localhost:5173"
        for module in (google_auth, google_login):
            self.patch(module, "get_settings", lambda: self.settings)
        self.exchange = self.patch(google_login, "_exchange")

    def start(self, **kw):
        res = google_auth.start(SimpleNamespace(base_url=SITE + "/"), **{"site": SITE, "role": "traveller", "page": "", **kw})
        query = {k: v[0] for k, v in parse_qs(urlsplit(res.headers["location"]).query).items()}
        return res, query

    def finish(self, query, cookie=None, claims=None, **kw):
        """Where the browser is sent, and the login cookie it gets."""
        token = {"iss": "https://accounts.google.com", "aud": "our-id", "exp": time.time() + 60, "nonce": query["nonce"],
                 "sub": "g1", "email": "New@Example.com", "email_verified": True, "name": "New Person", **(claims or {})}
        self.exchange.return_value = {"id_token": jwt.encode(token, "x" * 40, algorithm="HS256")}
        request = SimpleNamespace(base_url=SITE + "/", cookies={"google_login": query["nonce"] if cookie is None else cookie})
        res = google_auth.callback(request, **{"state": query["state"], "code": "c", "error": "", "db": self.db, **kw})
        cookies = [v.decode() for k, v in res.raw_headers if k == b"set-cookie"]
        login = next((c for c in cookies if c.startswith("jp_token=")), None)
        where = urlsplit(res.headers["location"])
        query = {k: v[0] for k, v in parse_qs(where.query).items()}
        self.new = query.get("new")
        if query["google"] != "ok":
            return res.headers["location"].removeprefix(SITE), login
        # The login page plays its animation, then opens this page
        self.assertEqual(where.path, "/partners/login" if query["page"].startswith("/partners") else "/login")
        return f"{where.scheme}://{where.netloc}{query['page']}".removeprefix(SITE), login

    def go(self, role="traveller", **claims):
        return self.finish(self.start(role=role)[1], claims=claims)

    def users(self):
        return self.db.scalar(select(func.count(User.id)))

    def old_account(self, email="new@example.com", smtp=""):
        self.settings.smtp_host = smtp
        code = test_email_codes.EmailCodeTests.ask(self, email) if smtp else None
        auth.register(UserCreate(full_name="Old", email=email, password="Password123", code=code), db=self.db)

    def test_start(self):
        res, q = self.start()
        self.assertEqual(q["redirect_uri"], SITE + "/api/auth/google/callback")
        self.assertNotIn("our-secret", res.headers["location"])
        cookie = res.headers["set-cookie"]
        self.assertIn("HttpOnly", cookie)
        self.assertIn("Secure", cookie)

    def test_new_person_then_again(self):
        where, login = self.go()
        self.assertEqual((where, self.new), ("/dashboard", "1"))
        self.assertIn("SameSite=strict", login)
        self.assertNotIn("Max-Age", login)
        user = self.db.scalar(select(User))
        self.assertEqual((user.email, user.full_name, user.role), ("new@example.com", "New Person", "traveller"))
        # Google's id counts, so a changed address still opens the same account
        self.assertEqual(self.go(email="moved@example.com")[0], "/dashboard")
        self.assertIsNone(self.new)
        self.assertEqual(self.users(), 1)

    def test_partner(self):
        self.assertEqual(self.go(role="partner")[0], "/partners/dashboard")
        self.assertEqual(self.go(), ("/login?google=other-role", None))

    def test_checked_account_is_joined_and_keeps_its_password(self):
        self.old_account(smtp="smtp.test")
        before = self.db.scalar(select(User)).hashed_password
        self.assertEqual(self.go()[0], "/dashboard")
        self.assertEqual(self.db.scalar(select(User)).hashed_password, before)
        self.assertEqual(self.users(), 1)
        self.assertEqual(self.go(sub="someone-else"), ("/login?google=failed", None))

    def test_unchecked_account_loses_its_password_first(self):
        self.old_account()
        before = self.db.scalar(select(User)).hashed_password
        self.assertEqual(self.go(), ("/login?google=secured", None))
        self.assertNotEqual(self.db.scalar(select(User)).hashed_password, before)
        self.assertEqual(self.go()[0], "/dashboard")

    def test_answers_that_are_not_trusted(self):
        for bad in ({"aud": "other-app"}, {"iss": "https://evil.test"}, {"exp": time.time() - 1}, {"nonce": "other"},
                    {"email_verified": False}, {"email": None}):
            self.assertEqual(self.go(**bad), ("/login?google=failed", None), bad)
        q = self.start()[1]
        self.assertEqual(self.finish(q, cookie="another-browser"), ("/login?google=expired", None))
        self.assertEqual(self.finish(q, cookie=""), ("/login?google=expired", None))
        self.assertEqual(self.finish({**q, "state": "made-up"}), ("/login?google=expired", None))
        self.assertEqual(self.finish(q, code="", error="access_denied"), ("/login?google=cancelled", None))
        self.assertEqual(self.users(), 0)
        self.assertEqual(self.db.scalar(select(func.count(EmailProof.user_id))), 0)

    def test_only_our_own_pages(self):
        for page, want in (("/dashboard/trips/5", "/dashboard/trips/5"), ("//evil.test", "/dashboard"),
                           ("https://evil.test", "/dashboard"), ("/dashboard/../x", "/dashboard"), ("/partners/dashboard", "/dashboard")):
            self.assertEqual(self.finish(self.start(page=page)[1])[0], want)
        self.assertTrue(self.finish(self.start(site="https://evil.test")[1])[0].startswith("/dashboard"))
        self.assertEqual(self.finish(self.start(site="http://localhost:5173")[1])[0], "http://localhost:5173/dashboard")

    def test_off_without_keys(self):
        self.settings.google_client_id = ""
        res = google_auth.start(SimpleNamespace(base_url=SITE + "/"), site=SITE, role="partner", page="")
        self.assertEqual(res.headers["location"], SITE + "/partners/login?google=off")


if __name__ == "__main__":
    unittest.main()

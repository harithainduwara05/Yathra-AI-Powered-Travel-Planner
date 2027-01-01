"""Forgotten passwords, and old logins ending when a password changes."""

import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import test_email_codes  # sets the test environment first

import bcrypt
import jwt
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError

from app import security
from app.routers import auth, profile
from app.schemas import EmailCodeIn, PasswordChange, PasswordReset, ResetCodeIn, UserCreate, UserLogin
from app.security import create_access_token, create_reset_token, get_current_user

OLD, NEW = "Password123", "Different456"
EMAIL = "new@example.com"
REQUEST = SimpleNamespace(client=SimpleNamespace(host="1.1.1.1"))


class PasswordResetTests(unittest.TestCase):
    # Helpers only: naming the class at module level would run its tests twice
    patch = test_email_codes.EmailCodeTests.patch
    fails = test_email_codes.EmailCodeTests.fails
    age = test_email_codes.EmailCodeTests.age
    wrong = test_email_codes.EmailCodeTests.wrong
    ask = test_email_codes.EmailCodeTests.ask
    register = test_email_codes.EmailCodeTests.register

    def setUp(self):
        test_email_codes.EmailCodeTests.setUp(self)
        salt = bcrypt.gensalt(4)  # quick hashes
        self.patch(security.bcrypt, "gensalt", lambda: salt)

    def account(self):
        return self.register(self.ask()).access_token

    def forgot(self, email=EMAIL):
        auth.forgot_password(EmailCodeIn(email=email), REQUEST, db=self.db)
        return self.smtp.send_message.call_args.args[0]["Subject"].split()[0]

    def verify(self, code):
        return auth.verify_reset_code(ResetCodeIn(email=EMAIL, code=code), db=self.db).reset_token

    def reset(self, token, password=NEW):
        return auth.reset_password(PasswordReset(reset_token=token, new_password=password), db=self.db)

    def login(self, password):
        return auth.login(UserLogin(email=EMAIL, password=password), REQUEST, db=self.db).access_token

    def me(self, token):
        return get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token), self.db)

    def test_whole_flow(self):
        old_login = self.account()
        self.assertEqual(self.me(old_login).email, EMAIL)
        for _ in range(5):
            self.fails(401, self.login, "Wrong-one1")
        self.fails(429, self.login, OLD)
        token = self.verify(self.forgot())
        self.assertEqual(self.reset(token).role, "traveller")
        self.fails(401, self.me, old_login)
        self.assertEqual(self.me(self.login(NEW)).email, EMAIL)  # the lock is gone too
        self.fails(401, self.login, OLD)
        self.fails(400, self.reset, token, "Another789")  # works once

    def test_unknown_email_and_wrong_codes(self):
        self.fails(404, self.forgot)
        self.account()
        code = self.forgot()
        for _ in range(5):
            self.fails(400, self.verify, self.wrong(code))
        self.fails(400, self.verify, code)

    def test_code_works_once_and_expires(self):
        self.account()
        code = self.forgot()
        self.verify(code)
        self.fails(400, self.verify, code)
        code = self.forgot()
        self.age(minutes=11)
        self.fails(400, self.verify, code)

    def test_signup_code_cannot_reset(self):
        code = self.ask()
        self.fails(400, self.verify, code)

    def test_tokens_cannot_be_swapped(self):
        login = self.account()
        user = self.me(login)
        self.fails(401, self.me, create_reset_token(user))
        self.fails(400, self.reset, login)
        s = self.settings
        for bad in ({"pwd": None}, {"exp": datetime.now(timezone.utc) - timedelta(minutes=1)}):
            p = jwt.decode(create_access_token(user), s.jwt_secret_key, algorithms=[s.jwt_algorithm])
            self.fails(401, self.me, jwt.encode({**p, **bad}, s.jwt_secret_key, algorithm=s.jwt_algorithm))

    def test_changing_the_password_ends_other_logins(self):
        mine, stolen = self.account(), self.login(OLD)
        new = profile.change_password(
            PasswordChange(current_password=OLD, new_password=NEW), user=self.me(mine), db=self.db).access_token
        self.fails(401, self.me, stolen)
        self.fails(401, self.me, mine)
        self.assertEqual(self.me(new).email, EMAIL)

    def test_password_rules(self):
        for bad in ("Short1a", "alllowercase1", "ALLUPPERCASE1", "12345678"):
            with self.assertRaises(ValidationError):
                UserCreate(full_name="N", email=EMAIL, password=bad)
            with self.assertRaises(ValidationError):
                PasswordReset(reset_token="x", new_password=bad)
        UserLogin(email=EMAIL, password="old")  # accounts from before the rules can still log in

    def test_off_without_smtp(self):
        self.settings.smtp_host = ""
        self.fails(503, self.forgot)


if __name__ == "__main__":
    unittest.main()

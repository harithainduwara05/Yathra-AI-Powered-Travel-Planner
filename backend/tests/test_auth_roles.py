"""Role-based auth separation and legacy users.role migration tests."""

import os
import unittest
from types import SimpleNamespace

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""  # never send email from tests, whatever .env says
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

import jwt  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine, inspect, text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

import app.main as main_mod  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import User  # noqa: E402
from app.routers import auth  # noqa: E402
from app.schemas import UserCreate, UserLogin  # noqa: E402
from app.security import require_partner, require_traveller  # noqa: E402


REQUEST = SimpleNamespace(client=SimpleNamespace(host="1.2.3.4"))


class AuthRoleTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)

    def test_register_and_jwt_role_claim(self):
        trav_res = auth.register(
            UserCreate(full_name="T User", email="t@example.com", password="password123", role="traveller"),
            db=self.db,
        )
        part_res = auth.register(
            UserCreate(full_name="P User", email="p@example.com", password="password123", role="partner"),
            db=self.db,
        )
        self.assertEqual(trav_res.user.role, "traveller")
        self.assertEqual(part_res.user.role, "partner")

        s = get_settings()
        t_payload = jwt.decode(trav_res.access_token, s.jwt_secret_key, algorithms=[s.jwt_algorithm])
        p_payload = jwt.decode(part_res.access_token, s.jwt_secret_key, algorithms=[s.jwt_algorithm])
        self.assertEqual(t_payload["role"], "traveller")
        self.assertEqual(p_payload["role"], "partner")

    def test_login_role_matching_and_rejection(self):
        auth.register(
            UserCreate(full_name="T User", email="t@example.com", password="password123", role="traveller"),
            db=self.db,
        )
        auth.register(
            UserCreate(full_name="P User", email="p@example.com", password="password123", role="partner"),
            db=self.db,
        )

        # Matching role succeeds
        ok_t = auth.login(request=REQUEST, data=UserLogin(email="t@example.com", password="password123", role="traveller"), db=self.db)
        self.assertEqual(ok_t.user.role, "traveller")
        ok_p = auth.login(request=REQUEST, data=UserLogin(email="p@example.com", password="password123", role="partner"), db=self.db)
        self.assertEqual(ok_p.user.role, "partner")

        # Cross-role login raises 403
        with self.assertRaises(HTTPException) as ctx_p:
            auth.login(request=REQUEST, data=UserLogin(email="p@example.com", password="password123", role="traveller"), db=self.db)
        self.assertEqual(ctx_p.exception.status_code, 403)

        with self.assertRaises(HTTPException) as ctx_t:
            auth.login(request=REQUEST, data=UserLogin(email="t@example.com", password="password123", role="partner"), db=self.db)
        self.assertEqual(ctx_t.exception.status_code, 403)

    def test_role_dependencies(self):
        trav = User(id=1, full_name="T", email="t@x.com", hashed_password="h", role="traveller")
        part = User(id=2, full_name="P", email="p@x.com", hashed_password="h", role="partner")

        self.assertIs(require_traveller(trav), trav)
        self.assertIs(require_partner(part), part)

        with self.assertRaises(HTTPException) as ctx1:
            require_partner(trav)
        self.assertEqual(ctx1.exception.status_code, 403)

        with self.assertRaises(HTTPException) as ctx2:
            require_traveller(part)
        self.assertEqual(ctx2.exception.status_code, 403)

    def test_legacy_user_role_migration_backfills_partners(self):
        legacy_engine = create_engine("sqlite://")
        self.addCleanup(legacy_engine.dispose)
        with legacy_engine.begin() as conn:
            conn.execute(text(
                "CREATE TABLE users (id INTEGER PRIMARY KEY, full_name VARCHAR(120), "
                "email VARCHAR(255) UNIQUE, hashed_password VARCHAR(255), created_at DATETIME)"
            ))
            conn.execute(text(
                "CREATE TABLE partner_businesses (id INTEGER PRIMARY KEY, user_id INTEGER)"
            ))
            conn.execute(text("INSERT INTO users (id, full_name, email, hashed_password) VALUES (1, 'Alice', 'a@x.com', 'h')"))
            conn.execute(text("INSERT INTO users (id, full_name, email, hashed_password) VALUES (2, 'Bob', 'b@x.com', 'h')"))
            conn.execute(text("INSERT INTO partner_businesses (id, user_id) VALUES (10, 2)"))

        orig_engine = main_mod.engine
        main_mod.engine = legacy_engine
        try:
            main_mod._ensure_user_role_column()
            # Idempotent second call
            main_mod._ensure_user_role_column()
        finally:
            main_mod.engine = orig_engine

        cols = {c["name"] for c in inspect(legacy_engine).get_columns("users")}
        self.assertIn("role", cols)
        with legacy_engine.connect() as conn:
            roles = dict(conn.execute(text("SELECT id, role FROM users")).all())
        self.assertEqual(roles, {1: "traveller", 2: "partner"})


if __name__ == "__main__":
    unittest.main()

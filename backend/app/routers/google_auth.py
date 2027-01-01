"""Continue with Google: /start sends the browser to Google, /callback logs the person in.

Afterwards the login page opens as ?google=ok&page=…, plays the same animation as after a password and goes on.
A new person gets an account. Someone whose email already has an account gets that one.
Problems go back to the login page as ?google=<reason>, which pages/Login.jsx explains.
"""

import re
import secrets
import urllib.parse
from datetime import datetime, timedelta, timezone
from typing import Literal

import jwt
from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import closing, google_login
from ..config import get_settings
from ..database import get_db
from ..models import EmailProof, User
from ..security import STEP_MINUTES, create_step_token, hash_password, start_session

router = APIRouter(prefix="/api/auth/google", tags=["auth"])

STATE_AUDIENCE = "google-login"
STATE_COOKIE = "google_login"
STATE_MINUTES = 10
KEEP_COOKIE = "jp_keep"  # read by frontend/src/lib/api.js when the account waits to be deleted
LOGIN_COOKIE = "jp_token"  # the same cookie as tokenStore in frontend/src/lib/api.js
HOME = {"traveller": "/dashboard", "partner": "/partners/dashboard"}
LOGIN = {"traveller": "/login", "partner": "/partners/login"}


def _own_site(request: Request) -> str:
    return str(request.base_url).rstrip("/")


def _redirect_uri(request: Request) -> str:
    return _own_site(request) + "/api/auth/google/callback"


def _go(url: str) -> RedirectResponse:
    return RedirectResponse(url, status_code=303, headers={"Cache-Control": "no-store"})


def _next_page(role: str, page: str) -> str:
    """The page they wanted before logging in, if it is a page of this role on our own site."""
    ours = re.fullmatch(r"/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*", page)
    return page if ours and page.startswith(HOME[role]) else HOME[role]


@router.get("/start", include_in_schema=False)
def start(request: Request, site: str = "", role: Literal["traveller", "partner"] = "traveller", page: str = ""):
    s, own = get_settings(), _own_site(request)
    # Only send people back to our own site, never to an address someone put in a link
    if site not in (own, *s.cors_origin_list):
        site = own
    if not (s.google_client_id and s.google_client_secret):
        return _go(f"{site}{LOGIN[role]}?google=off")
    nonce = secrets.token_urlsafe(24)
    state = jwt.encode(
        {"aud": STATE_AUDIENCE, "nonce": nonce, "site": site, "role": role, "page": _next_page(role, page),
         "exp": datetime.now(timezone.utc) + timedelta(minutes=STATE_MINUTES)},
        s.jwt_secret_key, algorithm=s.jwt_algorithm)
    res = _go(google_login.auth_url(_redirect_uri(request), state, nonce))
    # The answer must come back to the browser that asked, so nobody can log someone else in to their account
    res.set_cookie(STATE_COOKIE, nonce, max_age=STATE_MINUTES * 60, path="/api/auth/google", httponly=True,
                   samesite="lax", secure=own.startswith("https://"))
    return res


@router.get("/callback", include_in_schema=False)
def callback(request: Request, state: str = "", code: str = "", error: str = "", db: Session = Depends(get_db)):
    s, own = get_settings(), _own_site(request)
    try:
        asked = jwt.decode(state, s.jwt_secret_key, algorithms=[s.jwt_algorithm], audience=STATE_AUDIENCE)
    except jwt.PyJWTError:
        return _go(f"{own}/login?google=expired")
    site, role = asked["site"], asked["role"]

    def problem(reason: str) -> RedirectResponse:
        res = _go(f"{site}{LOGIN[role]}?google={reason}")
        res.delete_cookie(STATE_COOKIE, path="/api/auth/google")
        return res

    if not secrets.compare_digest(request.cookies.get(STATE_COOKIE, "").encode(), asked["nonce"].encode()):
        return problem("expired")
    if error or not code:
        return problem("cancelled" if error == "access_denied" else "failed")
    try:
        person = google_login.who(code, _redirect_uri(request), asked["nonce"])
        user, reason = find_or_create(db, person, role)
    except google_login.GoogleError:
        return problem("failed")
    except IntegrityError:  # the same new person twice at once
        db.rollback()
        return problem("failed")
    if user is None:
        return problem(reason)

    if closing.closes_at(db, user.id):
        res = problem("keep")
        res.set_cookie(KEEP_COOKIE, create_step_token(user, "keep-account"), max_age=STEP_MINUTES * 60, path="/",
                       samesite="strict", secure=own.startswith("https://"))
        return res

    query = {"google": "ok", "page": asked["page"], **({"new": "1"} if reason == "new" else {})}
    res = _go(f"{site}{LOGIN[role]}?{urllib.parse.urlencode(query)}")
    res.delete_cookie(STATE_COOKIE, path="/api/auth/google")
    # No end date: it goes away with the browser, like a login with a password
    res.set_cookie(LOGIN_COOKIE, start_session(db, user), path="/", samesite="strict", secure=own.startswith("https://"))
    return res


def _no_password() -> str:
    """A password nobody knows. "Forgot password" sets a real one."""
    return hash_password(secrets.token_urlsafe(32))


def find_or_create(db: Session, person: dict, role: str) -> tuple[User | None, str]:
    """(user, "new" or "") or (None, reason)."""
    new = ""
    proof = db.scalar(select(EmailProof).where(EmailProof.google_sub == person["sub"]))
    if proof:
        user = db.get(User, proof.user_id)
    else:
        user = db.scalar(select(User).where(User.email == person["email"]))
        proof = user and db.get(EmailProof, user.id)
    if user is not None and user.role != role:
        return None, "other-role"
    if user is not None and closing.is_closed(db, user.id):
        return None, "closed"
    if proof and proof.google_sub not in (None, person["sub"]):
        return None, "failed"  # the address now belongs to another Google account
    if user is None:
        user = User(full_name=person["name"], email=person["email"], hashed_password=_no_password(), role=role)
        db.add(user)
        db.flush()
        new = "new"
    elif proof is None:
        # Made before emails were checked, so someone else may have set this password. Remove it, or they
        # would share the account with the real owner of the address.
        user.hashed_password = _no_password()
        db.add(EmailProof(user_id=user.id, google_sub=person["sub"]))
        db.commit()
        return None, "secured"
    if proof is None:
        db.add(EmailProof(user_id=user.id, google_sub=person["sub"]))
    else:
        proof.google_sub = person["sub"]
    db.commit()
    return user, new

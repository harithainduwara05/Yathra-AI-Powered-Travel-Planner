"""Talks to Google for "Continue with Google" (OpenID Connect, authorization code flow).

The browser goes to Google and comes back to routers/google_auth.py with a code. Only this server, which
knows the client secret, can swap the code for who the person is.
"""

import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request

import jwt

from .config import get_settings

log = logging.getLogger("uvicorn.error")

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
ISSUERS = ("https://accounts.google.com", "accounts.google.com")


class GoogleError(Exception):
    """Google could not be reached, or its answer cannot be trusted."""


def auth_url(redirect_uri: str, state: str, nonce: str) -> str:
    return AUTH_URL + "?" + urllib.parse.urlencode({
        "client_id": get_settings().google_client_id, "redirect_uri": redirect_uri, "response_type": "code",
        "scope": "openid email profile", "state": state, "nonce": nonce, "prompt": "select_account",
    })


def _exchange(code: str, redirect_uri: str) -> dict:
    s = get_settings()
    body = urllib.parse.urlencode({
        "code": code, "client_id": s.google_client_id, "client_secret": s.google_client_secret,
        "redirect_uri": redirect_uri, "grant_type": "authorization_code",
    }).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(TOKEN_URL, data=body, method="POST"), timeout=15) as res:
            return json.load(res)
    except urllib.error.HTTPError as exc:
        # Google's short reason, such as invalid_client or redirect_uri_mismatch; holds no secrets
        log.error("Google login: token request answered %s: %s", exc.code, exc.read().decode(errors="replace")[:200])
        raise GoogleError() from exc
    except (OSError, ValueError) as exc:
        log.error("Google login: Google could not be reached: %s", exc)
        raise GoogleError() from exc


def who(code: str, redirect_uri: str, nonce: str) -> dict:
    """{"sub", "email", "name"} of the person. The email is one Google has verified."""
    try:
        # No signature check needed: the token comes straight from Google over HTTPS, not through the browser
        claims = jwt.decode(_exchange(code, redirect_uri)["id_token"], options={"verify_signature": False})
        good = (claims["iss"] in ISSUERS and claims["aud"] == get_settings().google_client_id
                and claims["exp"] > time.time() and claims["nonce"] == nonce and claims["email_verified"] is True)
        person = {"sub": str(claims["sub"]), "email": claims["email"].lower()}
    except (jwt.PyJWTError, KeyError, TypeError, AttributeError) as exc:
        raise GoogleError() from exc
    if not good:
        log.warning("Google login: the answer did not pass the checks")
        raise GoogleError()
    name = str(claims.get("name") or "").strip() or person["email"].split("@")[0]
    return {**person, "name": name[:120]}

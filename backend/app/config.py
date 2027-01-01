from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All secrets and config are read from backend/.env (or real env vars)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440  # one day
    # After this many wrong passwords an account is locked for that address, for this long
    login_max_attempts: int = 5
    login_lock_minutes: int = 15
    site_url: str = "https://yathratravel.duckdns.org"  # for links in emails
    cors_origins: str = "http://localhost:5173"

    # Sign-up codes by email. An empty host switches the check off: accounts are then made at once.
    smtp_host: str = ""
    smtp_port: int = 587  # 587 = STARTTLS, 465 = SSL
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""  # e.g. YATHRA <hello@example.com>; empty = smtp_user
    email_code_minutes: int = 10

    # Continue with Google. Empty = the button says it is not available.
    google_client_id: str = ""
    google_client_secret: str = ""

    # Trip planner. Empty keys are fine: each service then falls back to built-in mock data,
    # so the whole pipeline runs (and can be demoed) before real keys are added.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    chat_daily_limit: int = 14  # YATHRA AI messages per user per day; 0 = no limit
    plan_daily_limit: int = 10  # AI trip plans per user per day; 0 = no limit
    ai_at_once: int = 60  # AI answers and plans made at the same time; more wait in line
    google_maps_api_key: str = ""
    # Folder holding features.py and artifacts/budget_model.pkl; empty = the repo's "buget _predicter"
    budget_model_dir: str = ""
    # Pump prices in LKR per litre (Ceypetco). Update when prices change.
    fuel_price_petrol_92: float = 405.0
    fuel_price_petrol_95: float = 490.0
    fuel_price_auto_diesel: float = 397.0
    fuel_price_super_diesel: float = 530.0

    # Partner site: with no admin panel yet, new businesses go live at once. Set to false to hold them
    # as "pending" (the planner only uses "approved" ones).
    partner_auto_approve: bool = True
    upload_dir: str = ""  # empty = backend/uploads

    @property
    def upload_path(self) -> Path:
        return Path(self.upload_dir) if self.upload_dir else Path(__file__).resolve().parents[1] / "uploads"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

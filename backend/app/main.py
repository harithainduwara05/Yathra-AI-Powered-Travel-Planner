import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, text

from . import jobs
from .config import get_settings
from .database import Base, engine
from .routers import auth, bookings, chat, explore, google_auth, news, notifications, partners, places, profile, trips


def _ensure_user_role_column() -> None:
    """Add users.role to existing databases and promote existing partner owners."""
    cols = {c["name"] for c in inspect(engine).get_columns("users")}
    if "role" in cols:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'traveller'"))
        conn.execute(text("UPDATE users SET role = 'partner' WHERE id IN (SELECT DISTINCT user_id FROM partner_businesses)"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Creates tables on startup. Switch to Alembic migrations once the schema grows.
    Base.metadata.create_all(bind=engine)
    _ensure_user_role_column()
    if not get_settings().smtp_host:
        logging.getLogger("uvicorn.error").warning("SMTP_HOST is not set: new accounts are made without checking the email")
    background = asyncio.create_task(jobs.run_forever())
    yield
    background.cancel()


app = FastAPI(title="YATHRA API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(google_auth.router)
app.include_router(profile.router)
app.include_router(trips.router)
app.include_router(places.router)
app.include_router(chat.router)
app.include_router(partners.router)
app.include_router(bookings.router)
app.include_router(explore.router)
app.include_router(news.router)
app.include_router(notifications.router)

# Partner photos. Only files re-encoded by /api/partners/images are ever written here.
get_settings().upload_path.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=get_settings().upload_path), name="uploads")


@app.get("/api/health")
def health():
    return {"status": "ok"}

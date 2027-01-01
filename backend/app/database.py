import asyncio

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings

# Requests that use the database at the same time. Must stay below the 40 threads FastAPI runs them in.
REQUESTS = 30
_places = asyncio.Semaphore(REQUESTS)

_url = get_settings().database_url
# Enough connections for all of them and a few for AI work. PostgreSQL allows 100 by default.
_pool = {} if _url == "sqlite://" else {"pool_size": 10, "max_overflow": 30}
engine = create_engine(_url, pool_pre_ping=True, **_pool)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def release(db: Session) -> None:
    """Give the connection back before waiting for an outside service (AI, maps, news). The next query takes one again.

    There are few, so slow AI answers that each kept one would stop the whole site. Loaded rows stay usable.
    """
    db.commit()


async def get_db():
    """A session for one request. Requests beyond REQUESTS wait here, which costs no thread and no connection.

    Without this, many requests at once lock each other up: some hold every connection and need a thread to go on,
    while others hold every thread and need a connection.
    """
    await _places.acquire()
    db = SessionLocal()
    db.info["has_place"] = True
    try:
        yield db
    finally:
        db.close()
        leave(db)


def leave(db: Session) -> None:
    """Let the next request in. Only for work that goes on outside the request threads (see ai_pool)."""
    if db.info.pop("has_place", False):
        _places.release()

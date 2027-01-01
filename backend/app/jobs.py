"""Work the server does by itself every few minutes, started with the app (main.py)."""

import asyncio
import logging
from collections.abc import Callable

from sqlalchemy.orm import Session

from . import booking_news, closing, database, plan_watch

log = logging.getLogger("uvicorn.error")
FIRST_AFTER = 20  # seconds after the start
EVERY = 300

# (job, run it every n-th time)
JOBS: list[tuple[Callable[[Session], None], int]] = [
    (booking_news.close_unanswered, 1),
    (closing.finish, 1),
    (plan_watch.check, 12),
]


def _run(job: Callable[[Session], None]) -> None:
    try:
        with database.SessionLocal() as db:
            job(db)
    except Exception:  # noqa: BLE001 - the next round tries again
        log.exception("Job %s failed", job.__name__)


async def run_forever() -> None:
    await asyncio.sleep(FIRST_AFTER)
    n = 0
    while True:
        for job, every in JOBS:
            if n % every == 0:
                await asyncio.to_thread(_run, job)
        n += 1
        await asyncio.sleep(EVERY)

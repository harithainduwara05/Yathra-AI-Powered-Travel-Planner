"""Runs AI work (chat answers, trip plans) in its own threads, so slow answers never block the other pages.

AI_AT_ONCE run together and the rest wait in line, first come first served. Waiting costs no thread and no
database connection. Only someone who waited MAX_WAIT seconds without a turn is told to try again.
"""

import asyncio
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

from fastapi import HTTPException, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from .config import get_settings
from .database import leave, release

MAX_WAIT = 90  # nginx gives up after 180 seconds, and the answer itself needs time too


@lru_cache
def _pool() -> ThreadPoolExecutor:
    return ThreadPoolExecutor(max(1, get_settings().ai_at_once), thread_name_prefix="ai")


async def run[T](db: Session, work: Callable[[], T]) -> T:
    """Do the work when it is its turn. 503 after waiting too long; the work has then not started."""
    await run_in_threadpool(release, db)
    leave(db)
    job = _pool().submit(work)
    result = asyncio.wrap_future(job)
    done, _ = await asyncio.wait({result}, timeout=MAX_WAIT)
    if not done and job.cancel():  # cancel() only works while it is still in line
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE,
                            "YATHRA AI has a long line right now. Please try again in a few minutes.")
    return await result

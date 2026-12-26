"""Live travel alerts from Sri Lankan news (see app/news.py)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from .. import news
from ..catalog import DESTINATION_BY_SLUG
from ..database import get_db
from ..models import User
from ..security import get_current_user

router = APIRouter(prefix="/api/news", tags=["news"])


@router.get("/alerts")
def travel_alerts(
    destinations: str = Query(default="", description="Comma-separated destination slugs; empty = all of Sri Lanka"),
    hours: int = Query(default=news.ALERT_HOURS, ge=1, le=24 * news.KEEP_DAYS),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Stories that could change travel at these places or island-wide, most serious first.
    The feeds are read again when the last read is more than 15 minutes old."""
    slugs = [s for s in (x.strip() for x in destinations.split(",")) if s in DESTINATION_BY_SLUG]
    news.refresh(db)
    return {
        "alerts": news.alerts(db, slugs, hours),
        # Elsewhere in Sri Lanka, or places the story does not name; only when asking about some places
        "other_alerts": news.alerts(db, slugs, hours, others=True) if slugs else [],
        "window_hours": hours, **news.status(),
    }

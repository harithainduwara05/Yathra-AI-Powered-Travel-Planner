"""Ratings of partner businesses, written by travellers after an accepted booking.

Ranking uses a Bayesian average: a new business with one 5-star review should not beat one with
forty 4.8-star reviews. Each business starts as if it had PRIOR_COUNT reviews of PRIOR_RATING, and
real reviews pull it away from there.
"""

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .dates import today as sri_lanka_today
from .models import PartnerBooking, PartnerReview, User

PRIOR_RATING = 4.0
PRIOR_COUNT = 3


def summaries(db: Session, business_ids: list[int]) -> dict[int, dict]:
    """{business_id: {"average": 4.6, "count": 12}} for the businesses that have reviews."""
    if not business_ids:
        return {}
    rows = db.execute(
        select(PartnerReview.business_id, func.avg(PartnerReview.rating), func.count())
        .where(PartnerReview.business_id.in_(business_ids)).group_by(PartnerReview.business_id)
    ).all()
    return {bid: {"average": round(float(avg), 1), "count": n} for bid, avg, n in rows}


def weighted(summary: dict | None, prior: float = PRIOR_RATING, prior_count: int = PRIOR_COUNT) -> float:
    """Bayesian average on the 1–5 scale; no reviews gives the prior."""
    if not summary or not summary["count"]:
        return prior
    n = summary["count"]
    return (prior * prior_count + summary["average"] * n) / (prior_count + n)


def reviewable(booking: PartnerBooking, today: date | None = None) -> bool:
    """A booking can be rated once the partner accepted it and the stay or visit has begun."""
    return booking.status == "accepted" and booking.start_date <= (today or sri_lanka_today())


def recent(db: Session, business_id: int, limit: int = 20) -> list[dict]:
    """Newest reviews first, with only the reviewer's first name and the initial of the last name."""
    rows = db.execute(
        select(PartnerReview, User).join(User, User.id == PartnerReview.traveller_id)
        .where(PartnerReview.business_id == business_id).order_by(PartnerReview.created_at.desc(), PartnerReview.id.desc())
        .limit(limit)
    ).all()
    return [{
        "id": r.id, "rating": r.rating, "comment": r.comment, "author": short_name(u.full_name), "author_photo": u.photo,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    } for r, u in rows]


def short_name(full_name: str) -> str:
    parts = full_name.split()
    if not parts:
        return "Traveller"
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][0]}."

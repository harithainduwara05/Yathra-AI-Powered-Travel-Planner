"""Place details for travellers: a YATHRA partner with its rooms, prices and reviews, or a Google Maps place."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import reviews
from ..availability import Availability
from ..catalog import PARTNER_CATEGORIES
from ..config import get_settings
from ..database import get_db
from ..dates import today
from ..models import PartnerBooking, PartnerBusiness, PartnerReview, PartnerService, User
from ..planner import google_places
from ..planner.partners import nearest_destination
from ..planner.places import quote
from ..security import get_current_user

router = APIRouter(prefix="/api/places", tags=["places"])

SERVICE_FIELDS = ("id", "name", "description", "price_lkr", "unit", "capacity", "quantity", "features", "interests",
                  "duration_hours", "km_per_day", "extra_km_lkr", "images")


@router.get("/partners/{business_id}")
def partner_place(
    business_id: int,
    start: date | None = None,
    end: date | None = None,
    guests: int = Query(default=1, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """A verified partner as travellers see it. With `start` (and `end` for stays) each service also gets
    its price and whether it is free for `guests` on those dates."""
    b = db.get(PartnerBusiness, business_id)
    # Paused, pending and rejected businesses look the same as missing ones (the owner may still preview)
    if b is None or (not (b.active and b.status == "approved") and b.user_id != user.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This place is not available")
    services = db.scalars(select(PartnerService).where(PartnerService.business_id == b.id, PartnerService.active)
                          .order_by(PartnerService.price_lkr, PartnerService.id)).all()

    quotes = {}
    if start is not None:
        if start < today():
            start = today()
        last = end if end and end > start else start + timedelta(days=1)
        if (last - start).days > 60:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Dates can be at most 60 days apart")
        free = Availability(db, [s.id for s in services], start, last)
        quotes = {s.id: quote(s, b, start, last, guests, free) for s in services}

    near, km = nearest_destination(b.lat, b.lon)
    mine = []
    if user.role == "traveller":
        rows = db.execute(select(PartnerBooking, PartnerReview)
                          .outerjoin(PartnerReview, PartnerReview.booking_id == PartnerBooking.id)
                          .where(PartnerBooking.business_id == b.id, PartnerBooking.traveller_id == user.id)
                          .order_by(PartnerBooking.start_date.desc())).all()
        mine = [{
            "booking_id": bk.id, "service_name": bk.service_name, "start_date": bk.start_date.isoformat(),
            "end_date": bk.end_date.isoformat(), "status": bk.status, "reviewable": reviews.reviewable(bk),
            "review": {"rating": r.rating, "comment": r.comment} if r else None,
        } for bk, r in rows]

    return {
        "source": "yathra", "verified": True, "id": f"y-{b.id}", "business_id": b.id,
        "name": b.name, "category": b.category, "group": PARTNER_CATEGORIES[b.category]["group"],
        "description": b.description, "address": b.address, "lat": b.lat, "lon": b.lon,
        "phone": b.phone, "whatsapp": b.whatsapp, "email": b.email, "website": b.website, "languages": b.languages,
        "open_time": b.open_time, "close_time": b.close_time, "closed_days": b.closed_days, "images": b.images,
        "nearest": {"slug": near["slug"], "name": near["name"], "distance_km": round(km, 1)},
        "rating": reviews.summaries(db, [b.id]).get(b.id),
        "reviews": reviews.recent(db, b.id),
        "services": [{**{k: getattr(s, k) for k in SERVICE_FIELDS}, "quote": quotes.get(s.id)} for s in services],
        "my_bookings": mine,
        "is_owner": b.user_id == user.id,
    }


def _key() -> str:
    key = get_settings().google_maps_api_key
    if not key:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Google Maps is not set up on this server")
    return key


@router.get("/google/{place_id}")
def google_place(place_id: str, user: User = Depends(get_current_user)):
    """Details of a Google Maps place. Signed-in users only, because every call is paid for."""
    key = _key()
    try:
        return google_places.details(key, place_id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Place not found") from exc
    except google_places.PlacesError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Google Maps could not be reached. Try again soon.") from exc


@router.get("/photo", include_in_schema=False)
def google_photo(ref: str, sig: str):
    """Redirect to a Google photo. Only links this server signed work (see google_places.photo_path)."""
    if not google_places.check_photo(ref, sig):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Photo not found")
    try:
        uri = google_places.photo_uri(_key(), ref)
    except google_places.PlacesError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Photo unavailable") from exc
    return RedirectResponse(uri, status_code=status.HTTP_302_FOUND, headers={"Cache-Control": "private, max-age=1800"})

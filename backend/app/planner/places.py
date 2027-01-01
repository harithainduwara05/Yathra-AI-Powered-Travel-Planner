"""Places to stay, eat and visit near each stop of a trip: YATHRA partners first, Google Maps after.

    verified   approved, active partners near the stop (or serving it), best rated first. They have
               YATHRA prices, availability on the traveller's dates, reviews and booking.
    google     when a stop has fewer than PER_GROUP partners in a group, the gap is filled with the
               best-rated places Google Maps knows nearby. They are never shown as verified, have no
               YATHRA price, and a Google place that is already one of our partners is left out.

Vehicle hire is not listed here: it is for the whole trip, and the trip plan already picks one.
"""

import logging
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import reviews
from ..availability import Availability, open_on, price, units_needed
from ..catalog import PARTNER_CATEGORIES
from ..database import release
from ..models import PartnerBusiness, PartnerService
from . import geo, google_places
from .partners import MATCH_RADIUS_KM, _distance

log = logging.getLogger(__name__)

PER_GROUP = 6
GROUPS = ("stay", "food", "experience")
SAME_PLACE_KM = 0.15  # a Google place this close to a partner with a similar name is that partner
# Google ratings are averaged over many more reviews than ours, so they get a stronger prior
GOOGLE_PRIOR_COUNT = 50


def _words(name: str) -> set[str]:
    stop = {"the", "hotel", "resort", "restaurant", "cafe", "and", "by", "demo", "villa", "guest", "house"}
    return {w for w in re.findall(r"[a-z0-9]+", name.lower()) if w not in stop and len(w) > 2}


def _is_partner(g: dict, partners: list[PartnerBusiness]) -> bool:
    words = _words(g["name"])
    for b in partners:
        if g["lat"] is None:
            return False
        near = geo.distance_km(g["lat"], g["lon"], b.lat, b.lon) <= SAME_PLACE_KM
        if near or (words and words == _words(b.name)):
            return True
    return False


def stop_dates(trip, saved_plan: dict | None) -> dict[str, dict]:
    """When the trip is at each stop, from the saved plan's day-by-day itinerary.

    {slug: {"days": [dates there], "nights": (check-in, check-out) or None}}. Empty without a plan,
    because the order of the stops (and so their dates) is only known once the route is chosen.
    """
    out: dict[str, dict] = {}
    itinerary = (saved_plan or {}).get("itinerary") or []
    for i, d in enumerate(itinerary):
        day = trip.start_date + timedelta(days=d["day"] - 1)
        slugs = [s["slug"] if isinstance(s, dict) else s for s in d["stops"]]
        for slug in slugs:
            out.setdefault(slug, {"days": [], "night_dates": []})["days"].append(day)
        if slugs and i < len(itinerary) - 1:  # the night is spent at the day's last stop
            out[slugs[-1]]["night_dates"].append(day)
    for v in out.values():
        nights = v.pop("night_dates")
        v["nights"] = (min(nights), max(nights) + timedelta(days=1)) if nights else None
    return out


def _available(services, b, group, dates, free, guests) -> bool | None:
    if not dates:
        return None
    if group == "stay":
        if not dates["nights"]:
            return None
        start, end = dates["nights"]
        return any(free.fits(s, start, end, guests) for s in services)
    return any(open_on(b, d) and free.fits(s, d, d, guests) for s in services for d in dates["days"])


def _verified(b: PartnerBusiness, services: list[PartnerService], group: str, slug: str, km: float,
              rating: dict | None, available: bool | None) -> dict:
    cheapest = min(services, key=lambda s: s.price_lkr)
    features = list(dict.fromkeys(f for s in services for f in s.features))
    return {
        "source": "yathra", "verified": True, "id": f"y-{b.id}", "business_id": b.id, "group": group,
        "name": b.name, "category": b.category, "address": b.address, "lat": b.lat, "lon": b.lon,
        "distance_km": round(km, 1), "serves_area": km > MATCH_RADIUS_KM,
        "image": (b.images or next((s.images for s in services if s.images), None) or [None])[0],
        "rating": rating, "price_from": {"lkr": cheapest.price_lkr, "unit": cheapest.unit},
        "options": len(services), "features": features[:6], "available": available,
    }


def nearby(db: Session, trip, saved_plan: dict | None, api_key: str) -> dict:
    stops = [d for d in trip.destinations if d != trip.start_city] or list(trip.destinations)
    dates = stop_dates(trip, saved_plan)

    rows = db.execute(
        select(PartnerService, PartnerBusiness).join(PartnerBusiness, PartnerBusiness.id == PartnerService.business_id)
        .where(PartnerService.active, PartnerBusiness.active, PartnerBusiness.status == "approved")
        .order_by(PartnerService.id)
    ).all()
    by_business: dict[int, tuple[PartnerBusiness, list[PartnerService]]] = {}
    for s, b in rows:
        by_business.setdefault(b.id, (b, []))[1].append(s)
    businesses = [b for b, _ in by_business.values()]
    ratings = reviews.summaries(db, list(by_business))
    free = Availability(db, [s.id for s, _ in rows], trip.start_date, trip.end_date + timedelta(days=1))

    result, need_google = [], []
    for slug in stops:
        groups: dict[str, list] = {g: [] for g in GROUPS}
        for b, services in by_business.values():
            group = PARTNER_CATEGORIES[b.category]["group"]
            km = _distance(b, slug) if group in groups else None
            if km is None:
                continue
            avail = _available(services, b, group, dates.get(slug), free, trip.travelers)
            groups[group].append(_verified(b, services, group, slug, km, ratings.get(b.id), avail))
        for group, items in groups.items():
            # Best rated first; among equals, the ones free on the dates, then the nearest
            items.sort(key=lambda x: (-reviews.weighted(x["rating"]), x["available"] is False, x["distance_km"]))
            del items[PER_GROUP:]
            if len(items) < PER_GROUP:
                need_google.append((slug, group))
        p = geo.place(slug)
        d = dates.get(slug)
        result.append({
            "slug": slug, "name": p["name"], "lat": p["lat"], "lon": p["lon"],
            "dates": {"from": min(d["days"]).isoformat(), "to": max(d["days"]).isoformat(),
                      "nights": (d["nights"][1] - d["nights"][0]).days if d["nights"] else 0} if d else None,
            "groups": groups,
        })

    google = "off"
    if api_key and need_google:
        google = "on"
        release(db)

        def fetch(job):
            slug, group = job
            p = geo.place(slug)
            return job, google_places.nearby(api_key, slug, p["lat"], p["lon"], group)

        found: dict[tuple, list] = {}
        with ThreadPoolExecutor(max_workers=6) as pool:
            for job, places in pool.map(_try(fetch), need_google):
                if places is None:
                    google = "error"
                else:
                    found[job] = places
        for stop in result:
            p = geo.place(stop["slug"])
            for group, items in stop["groups"].items():
                extra = [g for g in found.get((stop["slug"], group), []) if not _is_partner(g, businesses)]
                for g in extra:
                    g["distance_km"] = round(geo.distance_km(p["lat"], p["lon"], g["lat"], g["lon"]), 1)
                extra.sort(key=lambda g: -reviews.weighted(g["rating"], prior_count=GOOGLE_PRIOR_COUNT))
                items.extend(extra[: PER_GROUP - len(items)])

    return {"stops": result, "google": google, "per_group": PER_GROUP, "travelers": trip.travelers,
            "has_dates": bool(dates)}


def _try(fn):
    """Wrap a Google call so one failing search leaves the others, and the partners, in place."""
    def run(job):
        try:
            return fn(job)
        except google_places.PlacesError:
            return job, None
    return run


def quote(service: PartnerService, b: PartnerBusiness, start: date, end: date, guests: int, free: Availability) -> dict:
    """Price and free places of one service on the traveller's dates (for the place details)."""
    if service.unit in ("person", "group"):
        end = start
    elif service.unit == "night" and end <= start:
        end = start + timedelta(days=1)
    closed = not open_on(b, start)
    return {
        "start_date": start.isoformat(), "end_date": end.isoformat(), "guests": guests,
        "units": units_needed(service, guests), "total_lkr": price(service, start, end, guests), "closed": closed,
        "available": not closed and free.fits(service, start, end, guests),
    }

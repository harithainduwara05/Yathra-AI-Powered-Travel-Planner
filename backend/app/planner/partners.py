"""Puts real partner services into a trip plan: stays, meals, a hired vehicle and guides or activities.

Plain rules, not the LLM, so a plan can never contain a made-up business or price:

    filter   approved and active, near the stop (or serves it), free on the dates, enough places
    rank     price against this trip's budget 35, traveller rating 20, distance 20, interests 15,
             complete listing 10
    fit      while the plan is over the traveller's budget, take a cheaper stay or drop an extra

The rating is the Bayesian average from reviews.py, so a business without reviews is neither
pushed up nor buried. Each pick says which part of the planner's average-based estimate it
replaces, so the new total does not count anything twice.
"""

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import reviews
from ..availability import Availability, price, units_needed
from ..catalog import DESTINATIONS, PARTNER_CATEGORIES
from ..models import PartnerBusiness, PartnerService
from . import budget, geo

MATCH_RADIUS_KM = 25
MAX_ALTERNATIVES = 2
MEALS_PER_DAY = 3  # a restaurant pick is one meal and replaces a third of that day's food estimate
HIRED_KM_PER_L = 12  # fuel use assumed when the hire price leaves fuel out
UNIT_LABELS = {"night": "a night", "day": "a day", "person": "per person", "group": "per group"}


def nearest_destination(lat: float, lon: float) -> tuple[dict, float]:
    return min(((d, geo.distance_km(lat, lon, d["lat"], d["lon"])) for d in DESTINATIONS), key=lambda x: x[1])


def _distance(b: PartnerBusiness, slug: str) -> float | None:
    """km from the business to a destination; None when it does not serve it."""
    p = geo.place(slug)
    km = geo.distance_km(b.lat, b.lon, p["lat"], p["lon"])
    return km if km <= MATCH_RADIUS_KM or slug in (b.service_areas or []) else None


def _score(s: PartnerService, b: PartnerBusiness, cost: float, target: float, km: float, interests: set,
           rating: dict | None = None) -> float:
    fit = 1.0 if cost <= target else max(0.0, 2 - cost / target) if target else 0.0
    near = max(0.0, 1 - km / MATCH_RADIUS_KM)
    likes = len(interests & set(s.interests)) / min(len(interests), len(s.interests)) if interests and s.interests else 0.5
    complete = (bool(s.images or b.images) + bool(s.description or b.description) + bool(s.features)) / 3
    stars = (reviews.weighted(rating) - 1) / 4
    return 35 * fit + 20 * stars + 20 * near + 15 * likes + 10 * complete


def _pick(group, s, b, slug, cost, replaces, score, km, travelers, start, end, days, nights=None, rating=None) -> dict:
    return {
        "group": group, "category": b.category, "destination": slug, "destination_name": geo.place(slug)["name"],
        "business_id": b.id, "business": b.name, "service_id": s.id, "service": s.name,
        "price_lkr": s.price_lkr, "unit": s.unit, "units": units_needed(s, travelers), "capacity": s.capacity,
        "start_date": start.isoformat(), "end_date": end.isoformat(), "days": days, "nights": nights,
        "cost_lkr": round(cost), "replaces_lkr": round(replaces), "score": round(score, 1),
        "distance_km": round(km, 1), "lat": b.lat, "lon": b.lon, "address": b.address,
        "phone": b.phone, "whatsapp": b.whatsapp, "features": s.features, "interests": s.interests,
        "image": (s.images or b.images or [None])[0], "rating": rating,
    }


def _open_on(b: PartnerBusiness, day) -> bool:
    return b.category == "accommodation" or day.weekday() not in (b.closed_days or [])


def match(db: Session, trip, days: list[dict], distance_km: float, extras: dict, transport: dict,
          hire: bool) -> dict:
    """Partner picks for the chosen route's `days` (service.day_plan) and the budget with their prices.

    hire: the traveller needs a vehicle and left the choice to YATHRA.
    """
    base_total = transport["estimate"] + sum(extras.values())
    user_budget = trip.budget_lkr or None
    # Aim each price at its share of the user's budget. A generous budget does not mean "find dearer ones".
    ratio = min(1.0, max(0.3, user_budget / base_total)) if user_budget and base_total else 1.0
    n_days, interests, group_size = len(days), set(trip.interests or []), trip.travelers
    date_of = {d["day"]: trip.start_date + timedelta(days=d["day"] - 1) for d in days}

    rows = db.execute(
        select(PartnerService, PartnerBusiness).join(PartnerBusiness, PartnerBusiness.id == PartnerService.business_id)
        .where(PartnerService.active, PartnerBusiness.active, PartnerBusiness.status == "approved")
    ).all()
    by_group: dict[str, list] = {"stay": [], "food": [], "vehicle": [], "experience": []}
    for s, b in rows:
        by_group[PARTNER_CATEGORIES[b.category]["group"]].append((s, b))
    free = Availability(db, [s.id for s, _ in rows], trip.start_date, trip.end_date + timedelta(days=1))
    ratings = reviews.summaries(db, list({b.id for _, b in rows}))

    choices: list[list[dict]] = []  # per slot: candidates, best first

    def add(candidates: list[dict]) -> None:
        if candidates:
            choices.append(sorted(candidates, key=lambda p: (-p["score"], p["cost_lkr"], p["service_id"])))

    # Stays: one per run of nights at the same place (each night is spent at the day's last stop)
    nights: list[tuple[str, int, int]] = []  # slug, first day, number of nights
    for d in days[:-1]:
        slug = d["stops"][-1]
        if nights and nights[-1][0] == slug:
            nights[-1] = (slug, nights[-1][1], nights[-1][2] + 1)
        else:
            nights.append((slug, d["day"], 1))
    for slug, first, n in nights:
        start, end = date_of[first], date_of[first] + timedelta(days=n)
        average = extras["stay"] / (n_days - 1) * n
        found = []
        for s, b in by_group["stay"]:
            km = _distance(b, slug)
            if km is None or not free.fits(s, start, end, group_size):
                continue
            cost = price(s, start, end, group_size)
            r = ratings.get(b.id)
            found.append(_pick("stay", s, b, slug, cost, average, _score(s, b, cost, average * ratio, km, interests, r),
                               km, group_size, start, end, list(range(first, first + n)), n, r))
        add(found)

    # One meal and one guide or activity per place, on the driest day there that works
    seen = dict.fromkeys(slug for d in days for slug in d["stops"])
    risk = {"low": 0, "medium": 1, "high": 2}
    for slug in seen:
        here = sorted((d for d in days if slug in d["stops"]), key=lambda d: (risk[d["risk"]], d["day"]))
        for group, average in (("food", extras["food"] / n_days / MEALS_PER_DAY), ("experience", extras["activities"] / n_days)):
            found = []
            for s, b in by_group[group]:
                km = _distance(b, slug)
                if km is None or (group == "experience" and interests and s.interests and not interests & set(s.interests)):
                    continue
                day = next((d["day"] for d in here if _open_on(b, date_of[d["day"]])
                            and free.fits(s, date_of[d["day"]], date_of[d["day"]], group_size)), None)
                if day is None:
                    continue
                cost = price(s, date_of[day], date_of[day], group_size)
                # The day's activity allowance also covers tickets, so a cheaper guide does not lower it
                replaces = average if group == "food" else min(average, cost)
                r = ratings.get(b.id)
                found.append(_pick(group, s, b, slug, cost, replaces, _score(s, b, cost, average * ratio, km, interests, r),
                                   km, group_size, date_of[day], date_of[day], [day], rating=r))
            add(found)

    # A hired vehicle for the whole trip, picked up at the start city
    if hire:
        found = []
        for s, b in by_group["vehicle"]:
            km = _distance(b, trip.start_city)
            if km is None or not free.fits(s, trip.start_date, trip.end_date, group_size):
                continue
            n = units_needed(s, group_size)
            fuel = 0 if "fuel_included" in s.features else distance_km / HIRED_KM_PER_L * budget.fuel_price("Petrol_92")[0] * n
            extra_km = max(0.0, distance_km - s.km_per_day * n_days) * (s.extra_km_lkr or 0) * n if s.km_per_day else 0
            cost = price(s, trip.start_date, trip.end_date, group_size) + fuel + extra_km
            r = ratings.get(b.id)
            p = _pick("vehicle", s, b, trip.start_city, cost, transport["estimate"],
                      _score(s, b, cost, transport["estimate"] * ratio, km, interests, r), km, group_size,
                      trip.start_date, trip.end_date, [d["day"] for d in days], rating=r)
            p.update(fuel_lkr=round(fuel), extra_km_lkr=round(extra_km), with_driver="driver_included" in s.features)
            found.append(p)
        add(found)

    chosen = _fit_budget([c[0] for c in choices], choices, base_total, user_budget)
    total = _total(chosen, base_total)
    picks = []
    for slot in choices:
        pick = next((p for p in chosen if p in slot), None)
        others = [p for p in slot if p is not pick][:MAX_ALTERNATIVES]
        if pick:
            picks.append({**pick, "alternatives": others})
    replaced = {g: sum(p["cost_lkr"] - p["replaces_lkr"] for p in chosen if p["group"] == g) for g in by_group}
    return {
        "picks": picks,
        "budget": {
            "transport": budget.round10(transport["estimate"] + replaced["vehicle"]),
            "stay": budget.round10(extras["stay"] + replaced["stay"]),
            "food": budget.round10(extras["food"] + replaced["food"]),
            "activities": budget.round10(extras["activities"] + replaced["experience"]),
            "total": budget.round10(total),
            "user_budget": user_budget,
            "difference": user_budget - budget.round10(total) if user_budget else None,
            "within_budget": total <= user_budget if user_budget else None,
        },
    }


def _total(picks: list[dict], base: float) -> float:
    return base + sum(p["cost_lkr"] - p["replaces_lkr"] for p in picks)


def _fit_budget(picks: list[dict], choices: list[list[dict]], base: float, user_budget: int | None) -> list[dict]:
    """Bring the total under the budget by the change that saves most: a cheaper stay, or no pick for a slot."""
    slots: list[dict | None] = list(picks)
    while user_budget and _total([p for p in slots if p], base) > user_budget:
        best = None
        for i, p in enumerate(slots):
            if p is None:
                continue
            extra = p["cost_lkr"] - p["replaces_lkr"]
            cheaper = min(choices[i], key=lambda c: c["cost_lkr"] - c["replaces_lkr"])
            options = [(p["cost_lkr"] - p["replaces_lkr"] - (cheaper["cost_lkr"] - cheaper["replaces_lkr"]), i, cheaper)]
            if extra > 0:
                options.append((extra, i, None))
            # Prefer keeping a partner when it saves as much as dropping it
            top = max(options, key=lambda o: (o[0], o[2] is not None))
            if top[0] > 0 and (best is None or top[0] > best[0]):
                best = top
        if best is None:
            break
        slots[best[1]] = best[2]
    return [p for p in slots if p]


def day_lines(picks: list[dict]) -> dict[int, list[str]]:
    """Short itinerary lines per day number, written from the database rather than by the LLM."""
    lines: dict[int, list[str]] = {}
    for p in picks:
        cost = f"LKR {p['price_lkr']:,} {UNIT_LABELS[p['unit']]}"
        text = {
            "stay": f"Stay: {p['business']}, {p['service']} ({cost})",
            "food": f"Eat: {p['business']}, {p['service']} ({cost})",
            "vehicle": f"Vehicle: {p['business']}, {p['service']} ({cost})",
            "experience": f"{p['business']}: {p['service']} ({cost})",
        }[p["group"]]
        for day in p["days"] if p["group"] == "stay" else p["days"][:1]:
            lines.setdefault(day, []).append(text)
    return lines


def search(db: Session, slug: str, category: str | None, start, end, guests: int, max_price: int | None,
           limit: int = 6) -> list[dict]:
    """Partners at one destination that are free on the dates, cheapest first (for YATHRA AI chat)."""
    query = (select(PartnerService, PartnerBusiness).join(PartnerBusiness, PartnerBusiness.id == PartnerService.business_id)
             .where(PartnerService.active, PartnerBusiness.active, PartnerBusiness.status == "approved"))
    if category:
        query = query.where(PartnerBusiness.category == category)
    rows = [(s, b, _distance(b, slug)) for s, b in db.execute(query)]
    rows = [r for r in rows if r[2] is not None]
    free = Availability(db, [s.id for s, _, _ in rows], start, end)
    ratings = reviews.summaries(db, list({b.id for _, b, _ in rows}))
    out = []
    for s, b, km in rows:
        one_day = s.unit in ("person", "group")
        last = start if one_day else end
        if (s.unit == "night" and end <= start) or not free.fits(s, start, last, guests):
            continue
        if one_day and not _open_on(b, start):
            continue
        if max_price and s.price_lkr > max_price:
            continue
        out.append({
            "business": b.name, "service": s.name, "category": b.category, "description": (s.description or b.description)[:240],
            "price_lkr": s.price_lkr, "price_unit": UNIT_LABELS[s.unit], "units_needed": units_needed(s, guests),
            "total_lkr": price(s, start, last, guests), "capacity": s.capacity, "features": s.features,
            "distance_km": round(km, 1), "address": b.address, "phone": b.phone,
            "rating": ratings.get(b.id),  # None = no reviews yet
        })
    return sorted(out, key=lambda x: x["total_lkr"])[:limit]

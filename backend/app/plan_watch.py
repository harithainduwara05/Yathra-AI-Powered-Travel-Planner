"""Looks again at the weather and news of planned trips that are close, and warns when something got worse.

It never changes a plan. The traveller is told (bell, email, trip page) and chooses: make a new plan or keep this one.
"""

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import closing, mailer, news
from .config import get_settings
from .dates import today
from .models import Notification, PlanChange, Trip, TripPlan, User
from .planner import weather

WEATHER_DAYS = 7  # forecasts further ahead change too much to worry anyone
NEWS_DAYS = 3


def _day(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d:%a} {d.day} {d:%b}"


def _weather(trip: Trip, plan: dict) -> list[dict]:
    """Days that now have a high risk of rain or storms, and had not when the plan was made."""
    first, last = max(trip.start_date, today()), min(trip.end_date, today() + timedelta(days=WEATHER_DAYS))
    planned = {(w["slug"], d["date"]): d["risk"] for w in plan.get("weather", []) for d in w["days"]}
    # Only where they are on that day; the whole route when the plan does not say
    places = {d["date"]: [s["slug"] for s in d["stops"]] for d in plan.get("itinerary", []) if d.get("stops")}
    now, _ = weather.trip_weather(trip.destinations, first, last)
    found = []
    for slug, w in now.items():
        if w["source"] != "open-meteo":
            continue  # only the usual weather of the month, which is no news
        for d in w["days"]:
            there = slug in places.get(d["date"], trip.destinations)
            if d["weather_code"] is not None and d["risk"] == "high" and there and planned.get((slug, d["date"])) not in (None, "high"):
                chance = f" ({d['rain_chance']}% chance of rain)" if d["rain_chance"] else ""
                found.append({"key": f"weather:{slug}:{d['date']}", "kind": "weather",
                              "text": f"{w['name']}, {_day(d['date'])}: heavy rain or storms are now expected{chance}."})
    return found


def _news(db: Session, trip: Trip, plan: dict) -> list[dict]:
    """Serious news about the places on the route, published after the plan was made."""
    made = datetime.fromisoformat(plan["generated_at"])
    return [{"key": f"news:{a['id']}", "kind": "news", "text": a["title"]}
            for a in news.alerts(db, [trip.start_city, *trip.destinations])
            if a["severity"] == "high" and datetime.fromisoformat(a["published_at"]) > made]


def check(db: Session) -> None:
    """Runs every hour (jobs.py)."""
    rows = db.execute(
        select(Trip, TripPlan).join(TripPlan, TripPlan.trip_id == Trip.id)
        .where(Trip.status == "planned", Trip.end_date >= today(), Trip.start_date <= today() + timedelta(days=WEATHER_DAYS))
    ).all()
    if any(trip.start_date <= today() + timedelta(days=NEWS_DAYS) for trip, _ in rows):
        news.refresh(db)
    db.commit()  # the weather service can be slow, so do not hold a connection meanwhile
    for trip, saved in rows:
        if closing.is_closed(db, trip.user_id):
            continue
        db.commit()
        found = _weather(trip, saved.plan)
        if trip.start_date <= today() + timedelta(days=NEWS_DAYS):
            found += _news(db, trip, saved.plan)
        _tell(db, trip, saved.plan["generated_at"], found)


def _tell(db: Session, trip: Trip, plan_of: str, found: list[dict]) -> None:
    row = db.get(PlanChange, trip.id, populate_existing=True)
    if row is None or row.plan_of != plan_of:
        if not found:
            return
        row = row or PlanChange(trip_id=trip.id)
        row.plan_of, row.seen, row.items = plan_of, [], []
        db.add(row)
    fresh = [f for f in found if f["key"] not in row.seen]
    if not fresh:
        return
    row.seen = [*row.seen, *(f["key"] for f in fresh)]
    row.items = [*row.items, *({"kind": f["kind"], "text": f["text"]} for f in fresh)]
    what = " and ".join(name for kind, name in (("weather", "the weather"), ("news", "the news")) if any(f["kind"] == kind for f in fresh))
    title, link = "Something changed for your trip", f"/dashboard/trips/{trip.id}"
    texts = [f["text"] for f in fresh]
    more = f" And {len(texts) - 3} more." if len(texts) > 3 else ""
    db.add(Notification(user_id=trip.user_id, kind="plan-changed", title=title,
                        body=f"{trip.title}: {' '.join(texts[:3])}{more} Your plan is still the same. You decide.", link=link))
    db.commit()
    user = db.get(User, trip.user_id)
    mailer.send_notice(
        user.email, f"{title}: {trip.title}", f"Hello {user.full_name},",
        f"There is a change in {what} since you made the plan for \"{trip.title}\". Your plan is still the same. "
        "You can make a new plan or keep this one.",
        [], ("What changed", "\n".join(texts)), ("Look at my trip", get_settings().site_url.rstrip("/") + link))


def waiting(db: Session, trip_id: int) -> list[dict]:
    """What the traveller has not decided about yet, for the plan they have now."""
    row, saved = db.get(PlanChange, trip_id), db.get(TripPlan, trip_id)
    return row.items if row and saved and row.plan_of == saved.plan.get("generated_at") else []


def keep_plan(db: Session, trip_id: int) -> None:
    row = db.get(PlanChange, trip_id)
    if row:
        row.items = []  # `seen` stays, so the same things are not told again
        db.commit()

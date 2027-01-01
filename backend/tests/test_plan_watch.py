"""Worse weather or serious news after a plan was made: the traveller is warned once and decides."""

import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine, event, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import mailer, news, plan_watch  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.dates import today  # noqa: E402
from app.models import AccountClosure, NewsItem, Notification, Trip, TripPlan, User  # noqa: E402
from app.planner import weather  # noqa: E402
from app.routers import trips  # noqa: E402


class PlanWatchTests(unittest.TestCase):
    def setUp(self):
        mail = get_settings().model_copy(update={"smtp_host": "smtp.test", "smtp_user": "site@example.com", "smtp_from": ""})
        self.sent, self.rain = [], {}
        for p in (patch.object(mailer, "get_settings", lambda: mail), patch.object(mailer, "_send", self.sent.append),
                  patch.object(mailer._outbox, "submit", lambda fn, *a: fn(*a)), patch.object(news, "refresh", lambda db: None),
                  patch.object(weather, "_forecast", self.forecast)):
            p.start()
            self.addCleanup(p.stop)
        engine = create_engine("sqlite://")
        event.listen(engine, "connect", lambda con, _: con.execute("PRAGMA foreign_keys=ON"))  # like PostgreSQL
        self.db = Session(engine, autoflush=False, expire_on_commit=False)
        self.addCleanup(self.db.close)
        Base.metadata.create_all(self.db.get_bind())
        self.ann = User(full_name="Ann Lee", email="ann@example.com", role="traveller", hashed_password="x")
        self.ben = User(full_name="Ben Lee", email="ben@example.com", role="traveller", hashed_password="x")
        self.db.add_all([self.ann, self.ben])
        self.db.flush()
        self.trip = self.make(2)

    def forecast(self, slug, start, end):
        if self.rain is None:
            raise OSError("down")
        days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
        return [{"date": d.isoformat(), "weather_code": 1, "temp_max": 28, "temp_min": 20, "rain_chance": self.rain.get((slug, d), 10),
                 "risk": weather.risk_of(self.rain.get((slug, d), 10), 1)} for d in days]

    def make(self, starts_in, **values):
        """Ella on the first two days, Galle on the third."""
        start = today() + timedelta(days=starts_in)
        trip = Trip(user_id=self.ann.id, **{"title": "South", "start_city": "colombo", "destinations": ["ella", "galle"], "start_date": start,
                    "end_date": start + timedelta(days=2), "travelers": 2, "budget_lkr": 1, "interests": [], "transport": "mixed", "status": "planned", **values})
        self.db.add(trip)
        self.db.flush()
        days = [(start + timedelta(days=i)).isoformat() for i in range(3)]
        self.db.add(TripPlan(trip_id=trip.id, options={}, plan={
            "generated_at": (datetime.now(timezone.utc) - timedelta(hours=5)).isoformat(timespec="seconds"),
            "weather": [{"slug": s, "days": [{"date": d, "risk": "low"} for d in days]} for s in ("ella", "galle")],
            "itinerary": [{"date": d, "stops": [{"slug": s, "name": s.title()}]} for d, s in zip(days, ("ella", "ella", "galle"))]}))
        self.db.commit()
        return trip

    def storm(self, slug, day, trip=None):
        self.rain[slug, (trip or self.trip).start_date + timedelta(days=day)] = 90

    def item(self, severity="high", hours_ago=1, places=("ella",)):
        self.db.add(NewsItem(url=f"https://n.example/{severity}{hours_ago}{places}", title=f"Road closed {severity} {hours_ago}", source="Test", excerpt="", category="roads",
                             severity=severity, destinations=list(places), nationwide=False, relevant=True, advice="",
                             published_at=datetime.now(timezone.utc) - timedelta(hours=hours_ago)))
        self.db.commit()

    def check(self):
        """What was told this time."""
        before = len(self.sent)
        plan_watch.check(self.db)
        return len(self.sent) - before

    def changes(self, trip=None):
        return trips.plan_changes((trip or self.trip).id, user=self.ann, db=self.db)

    def test_nothing_new(self):
        self.assertEqual((self.check(), self.changes()), (0, []))

    def test_worse_weather_is_told_once_and_the_plan_stays(self):
        plan = self.db.get(TripPlan, self.trip.id).plan
        self.storm("ella", 1)
        self.assertEqual(self.check(), 1)
        self.assertEqual(self.sent[0]["To"], "ann@example.com")
        self.assertIn("Your plan is still the same", self.sent[0].get_body(("plain",)).get_content())
        self.assertIn("Ella", self.changes()[0]["text"])
        note = self.db.scalar(select(Notification))
        self.assertEqual((note.kind, note.link), ("plan-changed", f"/dashboard/trips/{self.trip.id}"))
        self.assertEqual(self.check(), 0)
        self.storm("galle", 2)  # one more thing
        self.assertEqual((self.check(), len(self.changes())), (1, 2))
        self.assertEqual(self.db.get(TripPlan, self.trip.id, populate_existing=True).plan, plan)

        trips.keep_plan(self.trip.id, user=self.ann, db=self.db)
        self.assertEqual((self.check(), self.changes()), (0, []))

    def test_only_places_and_days_that_matter(self):
        self.storm("galle", 0)  # they are in Ella that day
        self.assertEqual(self.check(), 0)
        self.rain = None  # no forecast: the usual weather of the month is not news
        self.assertEqual(self.check(), 0)

    def test_news(self):
        self.item("medium")
        self.item(hours_ago=9)  # before the plan, which already knew it
        self.item(places=("jaffna",))
        self.assertEqual(self.check(), 0)
        self.item()
        self.assertEqual((self.check(), self.changes()), (1, [{"kind": "news", "text": "Road closed high 1"}]))

    def test_trips_that_are_left_alone(self):
        self.db.delete(self.trip)
        self.db.commit()
        for trip in (self.make(20), self.make(-9), self.make(2, status="draft")):
            self.storm("ella", 0, trip)
            self.storm("ella", 1, trip)
        self.item(hours_ago=2)
        self.assertEqual(self.check(), 0)
        closed = self.make(1)
        self.storm("ella", 0, closed)
        now = datetime.now(timezone.utc)
        self.db.add(AccountClosure(user_id=self.ann.id, requested_at=now, closes_at=now))
        self.db.commit()
        self.assertEqual(self.check(), 0)

    def test_a_new_plan_starts_again(self):
        self.storm("ella", 1)
        self.check()
        saved = self.db.get(TripPlan, self.trip.id)
        saved.plan = {**saved.plan, "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        self.db.commit()
        self.assertEqual(self.changes(), [])
        self.assertEqual(self.check(), 1)

    def test_only_the_owner(self):
        for fn in (trips.plan_changes, trips.keep_plan):
            with self.assertRaises(HTTPException) as e:
                fn(self.trip.id, user=self.ben, db=self.db)
            self.assertEqual(e.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()

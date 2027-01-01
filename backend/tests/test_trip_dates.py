"""Trips cannot be created in, moved to or planned for the past; trips that are over can still be edited."""

import os
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine, func, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import assistant, dates  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import Trip, User  # noqa: E402
from app.routers import trips  # noqa: E402
from app.schemas import TripIn  # noqa: E402

TODAY = dates.today()


def day(n):
    return TODAY + timedelta(days=n)


def data(start, end, **more):
    return TripIn(**{"title": "Trip", "start_city": "colombo", "destinations": ["galle"], "start_date": day(start),
                     "end_date": day(end), "travelers": 2, "budget_lkr": 50000, **more})


class TripDateTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)
        self.user = User(full_name="T", email="t@example.com", hashed_password="x", role="traveller")
        self.db.add(self.user)
        self.db.commit()

    def stored(self, start, end):
        trip = Trip(user_id=self.user.id, **data(start, end).model_dump())
        self.db.add(trip)
        self.db.commit()
        return trip.id

    def status(self, call, *args):
        try:
            call(*args, user=self.user, db=self.db)
            return 200
        except HTTPException as exc:
            return exc.status_code

    def test_create(self):
        for start, end, expected in ((-1, 2, 422), (-5, -3, 422), (0, 0, 200), (3, 5, 200)):
            self.assertEqual(self.status(trips.create_trip, data(start, end)), expected, (start, end))
        self.assertEqual(self.status(trips.create_trip, data(-2, 1, status="draft")), 422)

    def test_a_trip_that_is_over_keeps_its_dates(self):
        trip = self.stored(-10, -8)
        self.assertEqual(self.status(trips.update_trip, trip, data(-10, -8, notes="Lovely")), 200)
        self.assertEqual(self.status(trips.update_trip, trip, data(-9, -8)), 422)
        self.assertEqual(self.status(trips.update_trip, trip, data(-10, -7)), 422)
        self.assertEqual(self.status(trips.update_trip, trip, data(5, 7)), 200)

    def test_a_trip_under_way_can_be_made_longer(self):
        trip = self.stored(-1, 1)
        self.assertEqual(self.status(trips.update_trip, trip, data(-1, 4)), 200)
        self.assertEqual(self.status(trips.update_trip, trip, data(-1, -1)), 422)

    def test_only_a_trip_that_is_not_over_is_planned(self):
        with patch.object(trips, "plan_trip", side_effect=FileNotFoundError) as planner, self.assertLogs(trips.log):
            self.assertEqual(self.status(trips.make_plan, self.stored(-3, -1), None), 409)
            planner.assert_not_called()
            self.assertEqual(self.status(trips.make_plan, self.stored(-3, 0), None), 503)  # got as far as planning

    def test_assistant(self):
        trip = data(-3, 2).model_dump(mode="json")
        for tool in ("create_trip", "estimate_trip"):
            result = assistant.run_tool(tool, trip, self.user, self.db, [])
            self.assertIn("already passed", result["error"], tool)
        self.assertEqual(self.db.scalar(select(func.count(Trip.id))), 0)

    def test_today_is_the_day_in_sri_lanka(self):
        class Clock(datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime(2027, 1, 1, 19, 0, tzinfo=timezone.utc).astimezone(tz)
        with patch.object(dates, "datetime", Clock):
            self.assertEqual(dates.today().isoformat(), "2027-01-02")


class SriLankanDayTests(unittest.TestCase):
    """Just after midnight in Sri Lanka it is still the day before on a server that runs on UTC."""

    def test_no_code_uses_the_day_of_the_server(self):
        app = Path(dates.__file__).parent
        users = [str(p.relative_to(app)) for p in app.rglob("*.py") if "date.today(" in p.read_text(encoding="utf-8")]
        self.assertEqual(users, [])

    def test_today(self):
        for utc, day in (("2027-01-01T18:29", 1), ("2027-01-01T18:31", 2), ("2027-01-01T23:59", 2)):
            clock = MagicMock(wraps=datetime)
            clock.now = lambda tz: datetime.fromisoformat(utc + "+00:00").astimezone(tz)
            with patch.object(dates, "datetime", clock):
                self.assertEqual(dates.today().day, day, utc)


if __name__ == "__main__":
    unittest.main()

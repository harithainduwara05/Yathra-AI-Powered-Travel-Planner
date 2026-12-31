"""Trips that cannot be driven in their days are flagged, with a fix that works. Run from backend/:

    python -m unittest discover tests
"""

import os
import unittest
from datetime import date, timedelta
from types import SimpleNamespace
from unittest import mock

os.environ["DATABASE_URL"] = "sqlite://"  # in memory: never the real database
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from app.models import TripPlan  # noqa: E402
from app.planner import feasibility, routing, service  # noqa: E402
from app.routers import trips  # noqa: E402

FAR = ["jaffna", "arugam-bay", "yala", "galle"]


def legs(start, order):
    path = [start, *order, start]
    return [routing.mock_leg(a, b, False) for a, b in zip(path, path[1:])]


def assess(order, days, start="colombo"):
    return feasibility.assess(start, order, legs(start, order), days)


class FeasibilityTests(unittest.TestCase):
    def test_far_places_in_one_day_are_impossible(self):
        f = assess(FAR, 1)
        self.assertEqual(f["level"], "impossible")
        self.assertGreater(f["max_day_hours"], 20)
        self.assertIn("cannot be done", f["message"])

    def test_every_suggested_fix_really_works(self):
        for order, days in ((FAR, 1), (FAR, 4), (["jaffna"], 1), (["kandy", "ella", "jaffna"], 2)):
            f = assess(order, days)
            self.assertEqual(f["level"], "impossible")
            self.assertTrue(f["fixes"], (order, days))
            for fix in f["fixes"]:
                left = [s for s in order if s not in {d["slug"] for d in fix["drop"]}]
                self.assertTrue(left)
                self.assertNotEqual(assess(left, fix["days"])["level"], "impossible", (order, days, fix))

    def test_places_too_far_apart_are_named(self):
        # More days cannot shorten Jaffna to Arugam Bay
        self.assertIn("Jaffna to Arugam Bay alone", assess(FAR, 4)["message"])

    def test_an_easy_trip_has_no_warning(self):
        f = assess(["kandy"], 3)
        self.assertEqual((f["level"], f["message"], f["fixes"]), ("ok", "", []))

    def test_the_last_stop_is_not_reached_on_the_way_home(self):
        f = assess(["kandy", "ella"], 3)
        self.assertEqual(f["level"], "ok")
        self.assertGreater(f["days"][1]["hours"], 0)  # to Ella on day 2, home on day 3

    def test_an_easy_trip_is_spread_evenly(self):
        spread = feasibility.stops_per_day("colombo", ["bentota", "galle"], {}, 4)
        self.assertEqual(spread, [["bentota"], ["bentota"], ["galle"], ["galle"]])

    def test_both_directions_take_as_long(self):
        there, back = legs("colombo", ["jaffna"])
        self.assertEqual(there["drive_hours"], back["drive_hours"])

    def test_only_the_start_city(self):
        self.assertEqual(assess(["colombo"], 2)["level"], "ok")

    def test_a_single_place_too_far_for_a_day_trip_needs_more_days(self):
        self.assertEqual(assess(["jaffna"], 1)["fixes"], [{"days": 2, "drop": []}])

    def plan(self, order, days):
        start = date.today() + timedelta(days=60)
        trip = SimpleNamespace(id=1, start_city="colombo", destinations=order, start_date=start,
                               end_date=start + timedelta(days=days - 1), travelers=2, budget_lkr=1_000_000,
                               interests=[], transport="mixed")
        settings = service.get_settings().model_copy(update={"google_maps_api_key": "", "gemini_api_key": ""})
        climate = ({s: {"days": []} for s in order}, "climate")
        with mock.patch.object(service, "get_settings", return_value=settings), \
                mock.patch.object(service.weather, "trip_weather", return_value=climate):
            return service.plan_trip(trip, "comfort", None, "07:00")

    def test_the_plan_carries_the_check_and_does_not_praise_the_budget(self):
        p = self.plan(FAR, 1)
        self.assertEqual(p["feasibility"]["level"], "impossible")
        self.assertEqual(p["feasibility"]["days"][0]["hours"], p["itinerary"][0]["drive"]["hours"])
        self.assertTrue(any("cannot be done" in t for t in p["tips"]))
        self.assertFalse(any("fits your budget" in t for t in p["tips"]))

    def test_plans_saved_before_the_check_get_it_when_opened(self):
        old = self.plan(FAR, 1)
        expected = old.pop("feasibility")
        saved = TripPlan(trip_id=1, plan=old, options={})
        db = SimpleNamespace(get=lambda model, _id: saved if model is TripPlan
                             else SimpleNamespace(id=1, user_id=7, start_city="colombo"))
        self.assertEqual(trips.saved_plan(1, user=SimpleNamespace(id=7), db=db)["feasibility"], expected)


if __name__ == "__main__":
    unittest.main()

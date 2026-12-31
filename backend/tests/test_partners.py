"""Partner matching, availability and prices. Standard library only; run from backend/ with the venv:

    python -m unittest discover tests
"""

import os
import unittest
from datetime import date, timedelta
from types import SimpleNamespace

os.environ["DATABASE_URL"] = "sqlite://"  # in memory: never the real database
os.environ.setdefault("JWT_SECRET_KEY", "test-only")

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.availability import Availability, price  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import PartnerBlock, PartnerBooking, PartnerBusiness, PartnerService  # noqa: E402
from app.planner.partners import day_lines, match, search  # noqa: E402

START = date(2027, 3, 1)  # a Monday
ELLA, COLOMBO = (6.8667, 81.0466), (6.9271, 79.8612)
EXTRAS = {"stay": 28_000, "food": 33_000, "activities": 24_000}  # 2 people, 3 days, comfort
TRANSPORT = {"estimate": 60_000}
DAYS = [{"day": i, "stops": ["ella"], "risk": "low"} for i in (1, 2, 3)]


class PartnerTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)

    def add(self, category, unit, cost, capacity=2, at=ELLA, business=None, **service):
        b = PartnerBusiness(user_id=1, name=f"{category} {cost}", category=category, phone="0771234567", address="x",
                            lat=at[0], lon=at[1], **{"status": "approved", **(business or {})})
        self.db.add(b)
        self.db.flush()
        s = PartnerService(business_id=b.id, name="svc", price_lkr=cost, unit=unit, capacity=capacity, **service)
        self.db.add(s)
        self.db.commit()
        return s

    def plan(self, budget=200_000, travelers=2, interests=("hiking",), hire=True):
        trip = SimpleNamespace(start_city="colombo", start_date=START, end_date=START + timedelta(days=2),
                               travelers=travelers, budget_lkr=budget, interests=list(interests))
        return match(self.db, trip, DAYS, 400, EXTRAS, TRANSPORT, hire)

    def groups(self, plan):
        return {p["group"]: p for p in plan["picks"]}

    def test_no_partners_keeps_the_estimate(self):
        plan = self.plan()
        self.assertEqual(plan["picks"], [])
        self.assertEqual(plan["budget"]["total"], 145_000)

    def test_stay_replaces_the_average(self):
        s = self.add("accommodation", "night", 8_000)
        plan = self.plan()
        pick = self.groups(plan)["stay"]
        self.assertEqual((pick["service_id"], pick["cost_lkr"], pick["nights"]), (s.id, 16_000, 2))
        self.assertEqual(plan["budget"]["stay"], 16_000)
        self.assertEqual(plan["budget"]["total"], 145_000 - 28_000 + 16_000)

    def test_rooms_follow_the_group_size(self):
        self.add("accommodation", "night", 8_000, capacity=2, quantity=2)
        self.assertEqual(self.groups(self.plan(travelers=3))["stay"]["units"], 2)
        self.assertNotIn("stay", self.groups(self.plan(travelers=5)))  # would need 3 rooms

    def test_only_live_listings_nearby(self):
        self.add("accommodation", "night", 1_000, business={"status": "pending"})
        self.add("accommodation", "night", 1_000, business={"active": False})
        self.add("accommodation", "night", 1_000, active=False)
        self.add("accommodation", "night", 1_000, at=COLOMBO)
        self.assertEqual(self.plan()["picks"], [])

    def test_never_pushes_a_plan_over_budget(self):
        self.add("accommodation", "night", 90_000)
        cheap = self.add("accommodation", "night", 12_000, at=(6.95, 81.1))
        self.add("restaurant", "person", 30_000, capacity=40)
        plan = self.plan(budget=146_000)
        self.assertLessEqual(plan["budget"]["total"], 146_000)
        self.assertEqual(self.groups(plan)["stay"]["service_id"], cheap.id)
        self.assertNotIn("food", self.groups(plan))

    def test_blocked_and_booked_dates(self):
        s = self.add("accommodation", "night", 8_000)
        booking = PartnerBooking(business_id=s.business_id, service_id=s.id, traveller_id=1, service_name="svc", unit="night",
                                 start_date=START, end_date=START + timedelta(days=1), guests=2, units=1, total_lkr=1,
                                 phone="1", status="pending")
        self.db.add(booking)
        self.db.commit()
        self.assertIn("stay", self.groups(self.plan()))  # a request alone holds nothing
        booking.status = "accepted"
        self.db.commit()
        self.assertNotIn("stay", self.groups(self.plan()))
        # The check-out day is free for the next guest
        nxt = START + timedelta(days=1)
        self.assertTrue(Availability(self.db, [s.id], nxt, nxt + timedelta(days=1)).fits(s, nxt, nxt + timedelta(days=1), 2))
        booking.status = "cancelled"
        self.db.add(PartnerBlock(service_id=s.id, start_date=START, end_date=START))
        self.db.commit()
        self.assertNotIn("stay", self.groups(self.plan()))

    def test_closed_day_moves_the_meal(self):
        self.add("restaurant", "person", 900, capacity=40, business={"closed_days": [0]})  # closed on Monday
        self.assertEqual(self.groups(self.plan())["food"]["days"], [2])

    def test_vehicle_hire_cannot_start_on_a_closed_day(self):
        self.add("vehicle", "day", 10_000, capacity=4, at=COLOMBO, business={"closed_days": [0]})
        self.assertNotIn("vehicle", self.groups(self.plan()))  # the trip starts on a Monday
        self.assertEqual(search(self.db, "colombo", "vehicle", START, START + timedelta(days=2), 2, None), [])

    def test_guides_must_match_interests_and_may_serve_far_places(self):
        self.add("guide", "group", 6_000, capacity=6, interests=["history"])
        self.assertNotIn("experience", self.groups(self.plan()))
        self.add("guide", "group", 6_500, capacity=6, interests=["hiking"], at=COLOMBO, business={"service_areas": ["ella"]})
        self.assertEqual(self.groups(self.plan())["experience"]["price_lkr"], 6_500)

    def test_vehicle_adds_fuel_and_extra_km(self):
        s = self.add("vehicle", "day", 10_000, capacity=4, at=COLOMBO, km_per_day=100, extra_km_lkr=50)
        pick = self.groups(self.plan())["vehicle"]
        self.assertEqual(pick["extra_km_lkr"], 5_000)  # 400 km, 300 free
        self.assertEqual(pick["cost_lkr"], 30_000 + 5_000 + pick["fuel_lkr"])
        self.assertGreater(pick["fuel_lkr"], 0)
        s.features = ["fuel_included"]
        self.db.commit()
        self.assertEqual(self.groups(self.plan())["vehicle"]["fuel_lkr"], 0)
        self.assertNotIn("vehicle", self.groups(self.plan(hire=False)))

    def test_prices_per_unit(self):
        end = START + timedelta(days=2)
        cases = {"night": 1_000 * 2 * 2, "day": 1_000 * 2 * 3, "person": 1_000 * 3, "group": 1_000 * 2}
        for unit, expected in cases.items():
            self.assertEqual(price(PartnerService(unit=unit, price_lkr=1_000, capacity=2), START, end, 3), expected, unit)

    def test_search_and_lines(self):
        self.add("accommodation", "night", 9_000)
        self.add("accommodation", "night", 7_000)
        found = search(self.db, "ella", "accommodation", START, START + timedelta(days=1), 2, 8_000)
        self.assertEqual([f["price_lkr"] for f in found], [7_000])
        lines = day_lines(self.plan()["picks"])
        self.assertEqual(sorted(lines), [1, 2])
        self.assertIn("LKR", lines[1][0])


if __name__ == "__main__":
    unittest.main()

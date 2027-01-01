"""Reviews, nearby places (partners first, Google after) and place details. Run from backend/:

    python -m unittest discover tests
"""

import os
import unittest
from datetime import date, timedelta
from types import SimpleNamespace
from unittest import mock

os.environ["DATABASE_URL"] = "sqlite://"  # in memory: never the real database
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import reviews  # noqa: E402
from app.database import Base  # noqa: E402
from app.dates import today  # noqa: E402
from app.models import PartnerBooking, PartnerBusiness, PartnerService, User  # noqa: E402
from app.partner_schemas import BookingIn, ReviewIn  # noqa: E402
from app.planner import google_places, places  # noqa: E402
from app.planner.partners import match  # noqa: E402
from app.routers import bookings, explore  # noqa: E402

ELLA = (6.8667, 81.0466)
TODAY = today()
START = TODAY + timedelta(days=30)


def google_place(name, rating, count, at=(6.87, 81.05)):
    return {"source": "google", "verified": False, "id": f"g-{name}", "place_id": name, "group": None, "name": name,
            "category": "Hotel", "lat": at[0], "lon": at[1], "rating": {"average": rating, "count": count},
            "price_level": None, "maps_url": "", "address": "Ella", "image": None}


class PlacesTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        event.listen(engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)
        self.partner = self.user("Pat Partner", "partner")
        self.traveller = self.user("Tara Silva", "traveller")

    def user(self, name, role):
        u = User(full_name=name, email=f"{name.split()[0].lower()}@example.com", hashed_password="x", role=role)
        self.db.add(u)
        self.db.commit()
        return u

    def business(self, name, category="accommodation", unit="night", cost=8_000, at=ELLA, **extra):
        b = PartnerBusiness(user_id=self.partner.id, name=name, category=category, phone="0771234567", address="Ella",
                            lat=at[0], lon=at[1], status="approved", **extra)
        self.db.add(b)
        self.db.flush()
        s = PartnerService(business_id=b.id, name="Double room", price_lkr=cost, unit=unit, capacity=2, quantity=1)
        self.db.add(s)
        self.db.commit()
        return b, s

    def booking(self, b, s, start, status="accepted", traveller=None):
        bk = PartnerBooking(business_id=b.id, service_id=s.id, traveller_id=(traveller or self.traveller).id,
                            service_name=s.name, unit=s.unit, start_date=start, end_date=start + timedelta(days=1),
                            guests=2, units=1, total_lkr=s.price_lkr, phone="0771234567", status=status)
        self.db.add(bk)
        self.db.commit()
        return bk

    def review(self, b, s, rating, traveller=None):
        bk = self.booking(b, s, TODAY - timedelta(days=5), traveller=traveller)
        return bookings.review_booking(bk.id, ReviewIn(rating=rating), user=traveller or self.traveller, db=self.db)

    def trip(self, travelers=2):
        return SimpleNamespace(id=1, start_city="colombo", destinations=["ella"], start_date=START,
                               end_date=START + timedelta(days=2), travelers=travelers, budget_lkr=0, interests=[])

    # ---- Reviews ----

    def test_only_started_accepted_bookings_can_be_rated(self):
        b, s = self.business("Hill Stay")
        for bk in (self.booking(b, s, START), self.booking(b, s, TODAY - timedelta(days=3), status="pending")):
            with self.assertRaises(HTTPException) as err:
                bookings.review_booking(bk.id, ReviewIn(rating=5), user=self.traveller, db=self.db)
            self.assertEqual(err.exception.status_code, 409)

    def test_someone_elses_booking_cannot_be_rated(self):
        b, s = self.business("Hill Stay")
        bk = self.booking(b, s, TODAY - timedelta(days=3))
        other = self.user("Other Person", "traveller")
        with self.assertRaises(HTTPException) as err:
            bookings.review_booking(bk.id, ReviewIn(rating=1), user=other, db=self.db)
        self.assertEqual(err.exception.status_code, 404)

    def test_rating_again_updates_the_same_review(self):
        b, s = self.business("Hill Stay")
        bk = self.booking(b, s, TODAY - timedelta(days=3))
        bookings.review_booking(bk.id, ReviewIn(rating=2), user=self.traveller, db=self.db)
        out = bookings.review_booking(bk.id, ReviewIn(rating=5, comment="Lovely"), user=self.traveller, db=self.db)
        self.assertEqual((out.review_rating, out.review_comment), (5, "Lovely"))
        self.assertEqual(reviews.summaries(self.db, [b.id])[b.id], {"average": 5.0, "count": 1})

    def test_one_review_does_not_beat_many_good_ones(self):
        one = {"average": 5.0, "count": 1}
        many = {"average": 4.8, "count": 40}
        self.assertGreater(reviews.weighted(many), reviews.weighted(one))
        self.assertEqual(reviews.weighted(None), reviews.PRIOR_RATING)

    def test_reviews_show_a_short_name(self):
        b, s = self.business("Hill Stay")
        self.review(b, s, 4)
        self.assertEqual(reviews.recent(self.db, b.id)[0]["author"], "Tara S.")

    def test_rating_lifts_a_partner_in_the_plan(self):
        good, gs = self.business("Good Stay", cost=8_000)
        _, _ = self.business("Plain Stay", cost=8_000)
        for i in range(4):
            self.review(good, gs, 5, traveller=self.user(f"Guest{i} X", "traveller"))
        days = [{"day": i, "stops": ["ella"], "risk": "low"} for i in (1, 2, 3)]
        plan = match(self.db, self.trip(), days, 400, {"stay": 28_000, "food": 0, "activities": 0},
                     {"estimate": 60_000}, False)
        pick = plan["picks"][0]
        self.assertEqual(pick["business_id"], good.id)
        self.assertEqual(pick["rating"]["count"], 4)

    # ---- Nearby ----

    def test_partners_come_first_best_rated(self):
        low, ls = self.business("Low Stay")
        high, hs = self.business("High Stay")
        self.review(low, ls, 2)
        self.review(high, hs, 5, traveller=self.user("Ann B", "traveller"))
        out = places.nearby(self.db, self.trip(), None, api_key="")
        stay = out["stops"][0]["groups"]["stay"]
        self.assertEqual([x["name"] for x in stay], ["High Stay", "Low Stay"])
        self.assertTrue(all(x["verified"] for x in stay))
        self.assertEqual(out["google"], "off")

    def test_google_fills_the_gap_and_skips_our_partners(self):
        self.business("Ella Mist Homestay", at=(6.8712, 81.0489))
        found = [google_place("Ella Mist Homestay", 4.9, 900, at=(6.8713, 81.0489)),  # the same place
                 google_place("Few Reviews Inn", 5.0, 2), google_place("Popular Lodge", 4.6, 2000)]
        with mock.patch.object(google_places, "nearby", return_value=found) as call:
            out = places.nearby(self.db, self.trip(), None, api_key="key")
        stay = out["stops"][0]["groups"]["stay"]
        self.assertEqual([x["name"] for x in stay], ["Ella Mist Homestay", "Popular Lodge", "Few Reviews Inn"])
        self.assertEqual([x["verified"] for x in stay], [True, False, False])
        self.assertEqual(call.call_count, 3)  # stay, food and experience all had room

    def test_no_google_call_when_partners_fill_a_group(self):
        for i in range(places.PER_GROUP):
            self.business(f"Stay {i}")
            self.business(f"Food {i}", category="restaurant", unit="person")
            self.business(f"Tour {i}", category="guide", unit="group")
        with mock.patch.object(google_places, "nearby") as call:
            out = places.nearby(self.db, self.trip(), None, api_key="key")
        call.assert_not_called()
        self.assertEqual(out["google"], "off")

    def test_google_failure_keeps_the_partners(self):
        self.business("Hill Stay")
        with mock.patch.object(google_places, "nearby", side_effect=google_places.PlacesError("down")):
            out = places.nearby(self.db, self.trip(), None, api_key="key")
        self.assertEqual(out["google"], "error")
        self.assertEqual([x["name"] for x in out["stops"][0]["groups"]["stay"]], ["Hill Stay"])

    def test_availability_follows_the_saved_plan(self):
        b, s = self.business("Hill Stay")
        saved = {"itinerary": [{"day": 1, "stops": [{"slug": "ella"}]}, {"day": 2, "stops": [{"slug": "ella"}]},
                               {"day": 3, "stops": [{"slug": "ella"}]}]}
        out = places.nearby(self.db, self.trip(), saved, api_key="")
        self.assertTrue(out["stops"][0]["groups"]["stay"][0]["available"])
        self.assertEqual(out["stops"][0]["dates"]["nights"], 2)
        self.booking(b, s, START + timedelta(days=1))  # the only room, taken on the second night
        out = places.nearby(self.db, self.trip(), saved, api_key="")
        self.assertFalse(out["stops"][0]["groups"]["stay"][0]["available"])

    # ---- Place details ----

    def test_details_quote_the_dates(self):
        b, s = self.business("Hill Stay", cost=8_000)
        out = explore.partner_place(b.id, start=START, end=START + timedelta(days=2), guests=2,
                                    user=self.traveller, db=self.db)
        q = out["services"][0]["quote"]
        self.assertEqual((q["total_lkr"], q["available"]), (16_000, True))
        self.assertTrue(out["verified"])

    def ask(self, service, start, end=None):
        data = BookingIn(service_id=service.id, start_date=start, end_date=end, guests=2, phone="0771234567")
        return bookings.request_booking(data, user=self.traveller, db=self.db)

    def test_closed_days_cannot_be_booked(self):
        closed = {"closed_days": [START.weekday()]}
        for category, unit in (("restaurant", "person"), ("guide", "group"), ("vehicle", "day")):
            b, s = self.business(category, category, unit, **closed)
            with self.subTest(category), self.assertRaises(HTTPException) as err:
                self.ask(s, START)
            self.assertEqual(err.exception.status_code, 409)
            self.assertIn(f"closed on {START:%A}s", err.exception.detail)
            self.assertEqual(self.ask(s, START + timedelta(days=1)).status, "pending")
            quote = explore.partner_place(b.id, start=START, end=None, guests=2, user=self.traveller, db=self.db)["services"][0]["quote"]
            self.assertEqual((quote["closed"], quote["available"]), (True, False))

    def test_places_to_stay_ignore_closed_days(self):
        _, s = self.business("Ella Inn", closed_days=[START.weekday()])
        self.assertEqual(self.ask(s, START, START + timedelta(days=1)).status, "pending")

    def test_hidden_businesses_are_not_shown(self):
        b, _ = self.business("Paused Stay", active=False)
        with self.assertRaises(HTTPException) as err:
            explore.partner_place(b.id, user=self.traveller, db=self.db)
        self.assertEqual(err.exception.status_code, 404)
        self.assertTrue(explore.partner_place(b.id, user=self.partner, db=self.db)["is_owner"])  # owner preview

    def test_photo_links_must_be_signed(self):
        ref = "places/ChIJabcdefghij/photos/AXCi2Q7abcdefghijklmnop"
        path = google_places.photo_path(ref)
        sig = path.rsplit("sig=", 1)[1]
        self.assertTrue(google_places.check_photo(ref, sig))
        self.assertFalse(google_places.check_photo(ref, "0" * 32))
        self.assertFalse(google_places.check_photo("https://evil.example/x", sig))
        self.assertIsNone(google_places.photo_path("../../etc/passwd"))


if __name__ == "__main__":
    unittest.main()

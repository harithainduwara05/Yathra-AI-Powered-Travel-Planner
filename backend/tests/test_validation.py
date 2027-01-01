"""What people type: names, trip titles and phone numbers."""

import os
import unittest
from datetime import date

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from pydantic import ValidationError  # noqa: E402

from app.partner_schemas import BookingIn  # noqa: E402
from app.schemas import ProfileUpdate, TripIn, UserCreate  # noqa: E402


class ValidationTests(unittest.TestCase):
    def test_names(self):
        for typed, kept in (("Nimal Perera", "Nimal Perera"), ("  W.  A. de   Silva ", "W. A. de Silva"), ("O\u2019Brien-Lee", "O\u2019Brien-Lee"),
                            ("නිමල් ශ්\u200dරී පෙරේරා", "නිමල් ශ්\u200dරී පෙරේරා"), ("குமார்", "குமார்"), ("José", "José")):
            self.assertEqual(ProfileUpdate(full_name=typed).full_name, kept)
            self.assertEqual(UserCreate(full_name=typed, email="a@example.com", password="Password123").full_name, kept)
        for bad in ("", "   ", "\t\n", "A", "...", "--", "12345", "Nimal123", "<b>Nimal</b>", "a@example.com", "\u200b\u200b", "😀😀", "x" * 121):
            with self.assertRaises(ValidationError, msg=repr(bad)):
                ProfileUpdate(full_name=bad)

    def test_trip_title_is_never_blank(self):
        trip = {"start_city": "colombo", "destinations": ["ella"], "start_date": date(2027, 1, 1), "end_date": date(2027, 1, 2),
                "travelers": 1, "budget_lkr": 0}
        self.assertEqual([TripIn(title=t, **trip).title for t in ("   ", " Ella  trip ")], ["My trip", "Ella trip"])

    def test_phone(self):
        ok = {"service_id": 1, "start_date": date(2027, 1, 1), "guests": 1}
        for phone in ("0771234567", "+94 77 123 4567", "011 234-5678"):
            BookingIn(phone=phone, **ok)
        for phone in ("1-------", "0(((((((", "", "abc", "077 12"):
            with self.assertRaises(ValidationError, msg=phone):
                BookingIn(phone=phone, **ok)


if __name__ == "__main__":
    unittest.main()

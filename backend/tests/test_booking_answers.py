"""A traveller hears what happened to a booking request (bell and email)."""

import asyncio
import os
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app import booking_news, jobs, mailer  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.dates import SRI_LANKA, today  # noqa: E402
from app.models import PartnerBooking, PartnerBusiness, PartnerService, User  # noqa: E402
from app.partner_schemas import BookingReply, CancelIn, CancellationReply  # noqa: E402
from app.routers import bookings, notifications, partners  # noqa: E402


class BookingAnswerTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        self.db = Session(engine, autoflush=False, expire_on_commit=False)
        self.addCleanup(self.db.close)
        self.settings = get_settings().model_copy(update={
            "smtp_host": "smtp.test", "smtp_user": "yathra@example.com", "smtp_from": "", "site_url": "https://site.test/"})
        for module in (mailer, booking_news):
            self.patch(module, "get_settings", lambda: self.settings)
        self.patch(mailer, "_outbox", SimpleNamespace(submit=lambda fn, *a: fn(*a)))
        self.sent = self.patch(mailer, "_send")
        self.ann, self.other, self.owner = (
            User(full_name=n, email=f"{n.lower()}@example.com", hashed_password="x", role=r)
            for n, r in (("Ann", "traveller"), ("Other", "traveller"), ("Owner", "partner")))
        self.db.add_all([self.ann, self.other, self.owner])
        self.db.flush()
        self.shop = PartnerBusiness(user_id=self.owner.id, name="Lake\nView <b>Inn</b>", category="accommodation", phone="0771234567",
                                    address="x", lat=6.8, lon=81.0, status="approved")
        self.db.add(self.shop)
        self.db.flush()
        self.room = PartnerService(business_id=self.shop.id, name="Room", price_lkr=5000, unit="night", capacity=2)
        self.db.add(self.room)
        self.db.commit()

    def patch(self, *args):
        p = patch.object(*args)
        self.addCleanup(p.stop)
        return p.start()

    def book(self, start=5, status="pending", who=None):
        b = PartnerBooking(business_id=self.shop.id, service_id=self.room.id, traveller_id=(who or self.ann).id, service_name="Room",
                           unit="night", start_date=today() + timedelta(days=start), end_date=today() + timedelta(days=start + 2),
                           guests=2, units=1, total_lkr=10000, phone="0771234567", status=status)
        self.db.add(b)
        self.db.commit()
        return b

    def reply(self, b, status, reply=""):
        return partners.reply_to_booking(b.id, BookingReply(status=status, reply=reply), user=self.owner, db=self.db)

    def bell(self, who=None):
        return notifications.my_notifications(user=who or self.ann, db=self.db)

    def mail(self):
        msg = self.sent.call_args.args[0]
        return msg, msg.get_body(("plain",)).get_content(), msg.get_body(("html",)).get_content()

    def fails(self, status, fn, *args, **kwargs):
        with self.assertRaises(HTTPException) as e:
            fn(*args, **kwargs)
        self.assertEqual(e.exception.status_code, status)
        return e.exception.detail

    def test_accepted(self):
        b = self.book()
        self.reply(b, "accepted", "Ring the <bell>")
        msg, text, page = self.mail()
        self.assertEqual((msg["To"], msg["Subject"]), ("ann@example.com", "Booking confirmed: Lake View <b>Inn</b>"))
        for part in ("Room", "LKR 10,000", "Ring the <bell>", "https://site.test/dashboard/bookings"):
            self.assertIn(part, text)
        self.assertIn("Ring the &lt;bell&gt;", page)  # what a partner writes is never run as HTML
        self.assertNotIn("<b>Inn</b>", page)
        note = self.bell()
        self.assertEqual((note["unread"], note["items"][0].kind, note["items"][0].link),
                         (1, "booking-accepted", f"/dashboard/bookings#booking-{b.id}"))
        self.assertEqual(self.bell(self.other)["unread"], 0)

    def test_declined_needs_a_reason(self):
        b = self.book()
        self.assertIn("reason", self.fails(422, self.reply, b, "declined", "   "))
        self.assertEqual((b.status, self.sent.call_count, self.bell()["unread"]), ("pending", 0, 0))
        self.reply(b, "declined", "We are full")
        self.assertIn("Reason:\nWe are full", self.mail()[1])
        self.assertIn("We are full", self.bell()["items"][0].body)
        mine = bookings.my_bookings(user=self.ann, db=self.db)[0]
        self.assertEqual((mine.status, mine.reply), ("declined", "We are full"))
        self.fails(409, self.reply, b, "accepted")
        self.assertEqual(self.sent.call_count, 1)

    def test_mail_problems_do_not_stop_the_answer(self):
        for start, problem in ((5, mailer.MailError()), (10, ValueError("x"))):
            self.sent.side_effect = problem
            with patch.object(mailer.log, "exception"):
                self.assertEqual(self.reply(self.book(start, who=self.other), "accepted").status, "accepted")
        self.settings.smtp_host = ""
        self.reply(self.book(20), "accepted")
        self.assertEqual((self.sent.call_count, self.bell()["unread"]), (2, 1))

    def test_no_reply_closes_the_request_once(self):
        old, same_day, done = self.book(-1), self.book(0), self.book(-3, "accepted")
        self.assertEqual(self.bell()["unread"], 1)
        bookings.my_bookings(user=self.ann, db=self.db)
        partners.business_bookings(self.shop.id, user=self.owner, db=self.db)
        for b in (old, same_day, done):
            self.db.refresh(b)
        self.assertEqual([old.status, same_day.status, done.status], ["expired", "pending", "accepted"])
        self.assertEqual((self.bell()["unread"], self.sent.call_count), (1, 1))

    def test_time_to_answer(self):
        for days_ahead, hours in ((30, 48), (3, 48), (2, 24), (1, 12), (0, 3)):
            b = self.book(days_ahead)
            asked = datetime.now(timezone.utc)
            self.assertAlmostEqual((booking_news.reply_by(b) - asked).total_seconds(), hours * 3600, delta=60)
            b.created_at = asked - timedelta(hours=hours, minutes=-5)
            # an old request for the same days ahead, seen from the day it was sent
            b.start_date = b.created_at.astimezone(SRI_LANKA).date() + timedelta(days=days_ahead)
            self.db.commit()
            booking_news.close_unanswered(self.db)
            self.assertEqual(self.status(b), "pending" if b.start_date >= today() else "expired", days_ahead)
            b.created_at -= timedelta(minutes=10)
            b.status = "pending"
            self.db.commit()
            self.assertIn("time to answer", self.fails(409, self.reply, b, "accepted"))
            self.assertEqual(self.status(b), "expired", days_ahead)

    def test_the_server_closes_requests_by_itself(self):
        b = self.book(9)
        b.created_at = datetime.now(timezone.utc) - timedelta(days=3)
        self.db.commit()
        with patch.object(jobs.database, "SessionLocal", lambda: Session(self.db.get_bind(), expire_on_commit=False)), patch.object(jobs, "FIRST_AFTER", 0), patch.object(jobs, "JOBS", jobs.JOBS[:1]):
            async def a_moment():
                with self.assertRaises(TimeoutError):
                    await asyncio.wait_for(jobs.run_forever(), 0.5)
            asyncio.run(a_moment())
        self.assertEqual(self.status(b), "expired")

    # ---- cancelling ----

    def cancel(self, b, reason="", who=None):
        return bookings.cancel_booking(b.id, CancelIn(reason=reason), user=who or self.ann, db=self.db)

    def answer(self, b, approve, reply="", who=None):
        return partners.answer_cancellation(b.id, CancellationReply(approve=approve, reply=reply), user=who or self.owner, db=self.db)

    def status(self, b):
        self.db.refresh(b)
        return b.status

    def test_a_request_without_an_answer_is_cancelled_at_once(self):
        b = self.book()
        self.fails(404, self.cancel, b, who=self.other)
        self.assertEqual(self.cancel(b, "Plans changed").status, "cancelled")
        msg, text, _ = self.mail()
        self.assertEqual(msg["To"], "owner@example.com")
        self.assertIn("Plans changed", text)
        self.assertIn("/partners/dashboard/bookings", text)
        self.fails(409, self.reply, b, "accepted")
        self.fails(409, self.cancel, b)

    def test_an_accepted_booking_needs_the_partner(self):
        b = self.book(5, "accepted")
        out = self.cancel(b, "I am ill")
        self.assertEqual((out.status, out.cancellation.status), ("accepted", "open"))
        self.assertEqual((self.mail()[0]["To"], self.mail()[0]["Subject"]), ("owner@example.com", "A traveller wants to cancel: Ann"))
        self.fails(409, self.cancel, b)  # asking twice does not send more email
        seen = partners.business_bookings(self.shop.id, user=self.owner, db=self.db)[0]
        self.assertEqual((seen.cancellation.reason, seen.reply_by), ("I am ill", None))

        self.fails(422, self.answer, b, False)
        self.fails(404, self.answer, b, True, who=self.ann)
        self.assertEqual(self.answer(b, False, "Too late to fill the room").status, "accepted")
        self.assertEqual(self.bell()["items"][0].kind, "booking-kept")
        self.assertIn("Too late to fill the room", self.mail()[1])
        self.fails(409, self.answer, b, True)  # nothing open any more

        self.cancel(b)  # they may ask again
        self.assertEqual(self.answer(b, True, "Get well soon").status, "cancelled")
        self.assertEqual((self.mail()[0]["To"], self.bell()["items"][0].kind), ("ann@example.com", "booking-cancelled"))
        mine = bookings.my_bookings(user=self.ann, db=self.db)[0]
        self.assertEqual((mine.status, mine.cancellation.status, mine.cancellation.reply), ("cancelled", "approved", "Get well soon"))

    def test_the_place_is_held_until_the_partner_agrees(self):
        b = self.book(5, "accepted")
        self.cancel(b)
        second = self.book(5, who=self.other)
        self.assertIn("full", self.fails(409, self.reply, second, "accepted"))
        self.answer(b, True)
        self.reply(second, "accepted")

    def test_a_booking_that_started_cannot_be_cancelled(self):
        self.assertIn("started", self.fails(409, self.cancel, self.book(0, "accepted")))

    def test_reading_keeps_newer_ones_unread(self):
        self.reply(self.book(), "accepted")
        seen = self.bell()["items"][0].id
        self.reply(self.book(20), "accepted")
        notifications.mark_read(seen, user=self.other, db=self.db)  # someone else cannot touch them
        self.assertEqual(self.bell()["unread"], 2)
        notifications.mark_read(seen, user=self.ann, db=self.db)
        self.db.expire_all()
        self.assertEqual([self.bell()["unread"], [n.read for n in self.bell()["items"]]], [1, [False, True]])


if __name__ == "__main__":
    unittest.main()

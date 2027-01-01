"""Tells a traveller what happened to a booking request: a notification on the site and an email.

Called after the booking itself is saved. The email goes out in the background, so a mail problem never
stops a partner's answer.
"""

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from . import mailer
from .config import get_settings
from .dates import today
from .models import Notification, PartnerBooking, PartnerBusiness, User

# status: (title, first sentence of the email); {name} is the business
TEXTS = {
    "accepted": ("Booking confirmed", "Good news: {name} accepted your booking."),
    "declined": ("Booking not accepted", "{name} could not accept your booking request."),
    "expired": ("No reply to your booking", "{name} did not answer before your start date, so the request is closed."),
}


def _dates(b: PartnerBooking) -> str:
    start, end = (f"{d.day} {d:%b %Y}" for d in (b.start_date, b.end_date))
    return start if start == end else f"{start} to {end}"


def answered(db: Session, booking: PartnerBooking) -> None:
    """Adds the notification and commits, then emails the traveller."""
    name = db.scalar(select(PartnerBusiness.name).where(PartnerBusiness.id == booking.business_id))
    traveller = db.get(User, booking.traveller_id)
    title, sentence = TEXTS[booking.status]
    sentence = sentence.format(name=name)
    note = f"{sentence} {'Reason' if booking.status == 'declined' else 'Message'}: {booking.reply}" if booking.reply else sentence
    db.add(Notification(user_id=traveller.id, kind=f"booking-{booking.status}", title=title, body=note,
                        link=f"/dashboard/bookings#booking-{booking.id}"))
    db.commit()
    mailer.send_notice(
        traveller.email, f"{title}: {name}", f"Hello {traveller.full_name},", sentence,
        facts=[("Service", booking.service_name), ("Dates", _dates(booking)), ("Guests", str(booking.guests)),
               ("Total", f"LKR {booking.total_lkr:,} (paid to the business directly)")],
        quote=("Reason" if booking.status == "declined" else f"Message from {name}", booking.reply),
        button=("See your bookings", f"{get_settings().site_url.rstrip('/')}/dashboard/bookings"),
    )


def close_unanswered(db: Session, *where) -> None:
    """Requests nobody answered before their start date become "expired". Runs when either side looks at bookings."""
    ids = db.scalars(
        update(PartnerBooking).where(PartnerBooking.status == "pending", PartnerBooking.start_date < today(), *where)
        .values(status="expired").returning(PartnerBooking.id).execution_options(synchronize_session=False)
    ).all()
    db.commit()
    if ids:
        # populate_existing: rows this session read before the update are out of date
        closed = select(PartnerBooking).where(PartnerBooking.id.in_(ids)).execution_options(populate_existing=True)
        for booking in db.scalars(closed).all():
            answered(db, booking)

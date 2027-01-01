"""Tells people what happened to a booking: the traveller on the site and by email, the partner by email.
Also closes requests that the partner did not answer before the start date.

Called after the booking itself is saved. Emails go out in the background, so a mail problem never stops an answer.
"""

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from . import mailer
from .config import get_settings
from .dates import today
from .models import Notification, PartnerBooking, PartnerBusiness, User

# kind: (title, first sentence, name of the quoted words); {name} is the business
TRAVELLER = {
    "accepted": ("Booking confirmed", "Good news: {name} accepted your booking.", "Message"),
    "declined": ("Booking not accepted", "{name} could not accept your booking request.", "Reason"),
    "expired": ("No reply to your booking", "{name} did not answer before your start date, so the request is closed.", ""),
    "cancelled": ("Booking cancelled", "{name} agreed to cancel your booking.", "Message"),
    "kept": ("Cancellation not accepted", "{name} did not agree to cancel, so your booking stays in place.", "Reason"),
}
# {name} is the traveller
PARTNER = {
    "withdrawn": ("Booking request cancelled", "{name} cancelled this booking request. You do not need to do anything."),
    "cancel-asked": ("A traveller wants to cancel", "{name} asks to cancel a booking you accepted. It stays in place until you agree."),
}


def _email(booking: PartnerBooking, to: User, title: str, subject: str, sentence: str, quote: tuple[str, str], page: str) -> None:
    start, end = (f"{d.day} {d:%b %Y}" for d in (booking.start_date, booking.end_date))
    mailer.send_notice(
        to.email, f"{title}: {subject}", f"Hello {to.full_name},", sentence,
        facts=[("Service", booking.service_name), ("Dates", start if start == end else f"{start} to {end}"),
               ("Guests", str(booking.guests)), ("Total", f"LKR {booking.total_lkr:,} (paid to the business directly)")],
        quote=quote, button=("See your bookings", get_settings().site_url.rstrip("/") + page))


def tell_traveller(db: Session, booking: PartnerBooking, kind: str, words: str = "") -> None:
    """Adds the notification and commits, then emails. `words` is what the partner wrote."""
    name = db.scalar(select(PartnerBusiness.name).where(PartnerBusiness.id == booking.business_id))
    traveller = db.get(User, booking.traveller_id)
    title, sentence, label = TRAVELLER[kind]
    sentence = sentence.format(name=name)
    db.add(Notification(user_id=traveller.id, kind=f"booking-{kind}", title=title,
                        body=f"{sentence} {label}: {words}" if words else sentence,
                        link=f"/dashboard/bookings#booking-{booking.id}"))
    db.commit()
    _email(booking, traveller, title, name, sentence, (label, words), "/dashboard/bookings")


def tell_partner(db: Session, booking: PartnerBooking, kind: str, words: str = "") -> None:
    owner = db.scalar(select(User).join(PartnerBusiness, PartnerBusiness.user_id == User.id)
                      .where(PartnerBusiness.id == booking.business_id))
    name = db.get(User, booking.traveller_id).full_name
    title, sentence = PARTNER[kind]
    _email(booking, owner, title, name, sentence.format(name=name), ("Reason", words), "/partners/dashboard/bookings")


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
            tell_traveller(db, booking, "expired")

"""The traveller's side of partner bookings: ask, list, cancel and rate. The partner answers in routers/partners.py."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .. import booking_news, reviews
from ..availability import Availability, open_on, price, units_needed
from ..database import get_db
from ..dates import today
from ..models import BookingCancellation, PartnerBooking, PartnerBusiness, PartnerReview, PartnerService, Trip, User
from ..partner_schemas import BookingIn, CancelIn, ReviewIn, TravellerBookingOut
from ..security import require_traveller

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


EXTRA = ("reply_by", "cancellation", "business_name", "reviewable", "review_rating", "review_comment")


def _out(b: PartnerBooking, name: str, review: PartnerReview | None = None, cancellation: BookingCancellation | None = None) -> TravellerBookingOut:
    return TravellerBookingOut(
        **{k: getattr(b, k) for k in TravellerBookingOut.model_fields if k not in EXTRA},
        reply_by=booking_news.reply_by(b) if b.status == "pending" else None, cancellation=cancellation,
        business_name=name, reviewable=reviews.reviewable(b),
        review_rating=review.rating if review else None, review_comment=review.comment if review else "",
    )


@router.get("", response_model=list[TravellerBookingOut])
def my_bookings(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    booking_news.close_unanswered(db, PartnerBooking.traveller_id == user.id)
    rows = db.execute(select(PartnerBooking, PartnerBusiness.name, PartnerReview, BookingCancellation)
                      .join(PartnerBusiness, PartnerBusiness.id == PartnerBooking.business_id)
                      .outerjoin(PartnerReview, PartnerReview.booking_id == PartnerBooking.id)
                      .outerjoin(BookingCancellation, BookingCancellation.booking_id == PartnerBooking.id)
                      .where(PartnerBooking.traveller_id == user.id).order_by(PartnerBooking.id.desc())).all()
    return [_out(b, name, r, c) for b, name, r, c in rows]


@router.post("", response_model=TravellerBookingOut, status_code=status.HTTP_201_CREATED)
def request_booking(data: BookingIn, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Ask a partner for a booking. It is only a request until the partner accepts it."""
    service = db.get(PartnerService, data.service_id)
    business = service and db.get(PartnerBusiness, service.business_id)
    if service is None or not (service.active and business.active and business.status == "approved"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This service is not available")
    if business.user_id == user.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "You cannot book your own service")
    if data.trip_id is not None:
        trip = db.get(Trip, data.trip_id)
        if trip is None or trip.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Trip not found")

    end = data.end_date or data.start_date
    if service.unit in ("person", "group"):
        end = data.start_date
    if data.start_date < today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The start date has passed")
    if end < data.start_date or (service.unit == "night" and end == data.start_date):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The end date must be after the start date")
    if (end - data.start_date).days > 60:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A booking can be at most 60 days long")
    if not open_on(business, data.start_date):
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"{business.name} is closed on {data.start_date:%A}s. Please choose another day.")
    if not Availability(db, [service.id], data.start_date, end).fits(service, data.start_date, end, data.guests):
        raise HTTPException(status.HTTP_409_CONFLICT, "Not enough places on those dates")

    booking = PartnerBooking(
        business_id=business.id, service_id=service.id, traveller_id=user.id, trip_id=data.trip_id,
        service_name=service.name, unit=service.unit, start_date=data.start_date, end_date=end, guests=data.guests,
        units=units_needed(service, data.guests), total_lkr=price(service, data.start_date, end, data.guests),
        phone=data.phone, message=data.message, status="pending",
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return _out(booking, business.name)


@router.post("/{booking_id}/cancel", response_model=TravellerBookingOut)
def cancel_booking(booking_id: int, data: CancelIn | None = None, user: User = Depends(require_traveller),
                   db: Session = Depends(get_db)):
    """A request without an answer is cancelled at once. One the partner accepted is only cancelled when they agree."""
    booking = db.get(PartnerBooking, booking_id)
    if booking is None or booking.traveller_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    reason = data.reason if data else ""
    asked = db.get(BookingCancellation, booking.id)
    if booking.status == "pending":
        # Only if the partner has not accepted it at this very moment
        done = db.execute(update(PartnerBooking).where(PartnerBooking.id == booking.id, PartnerBooking.status == "pending")
                          .values(status="cancelled").execution_options(synchronize_session=False)).rowcount
        db.commit()
        db.refresh(booking)
        if not done:
            raise HTTPException(status.HTTP_409_CONFLICT, "The business has just answered. Please look at the booking again.")
        booking_news.tell_partner(db, booking, "withdrawn", reason)
    elif booking.status == "accepted":
        if booking.start_date <= today():
            raise HTTPException(status.HTTP_409_CONFLICT, "This booking has already started. Please call the business.")
        if asked and asked.status == "open":
            raise HTTPException(status.HTTP_409_CONFLICT, "You already asked to cancel. The business has not answered yet.")
        if asked is None:
            asked = BookingCancellation(booking_id=booking.id)
            db.add(asked)
        asked.status, asked.reason, asked.reply = "open", reason, ""
        db.commit()
        booking_news.tell_partner(db, booking, "cancel-asked", reason)
    else:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This booking is already {booking.status}")
    return _out(booking, db.get(PartnerBusiness, booking.business_id).name, cancellation=asked)


@router.put("/{booking_id}/review", response_model=TravellerBookingOut)
def review_booking(booking_id: int, data: ReviewIn, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Rate a business after a booking it accepted has begun. Saying it again changes the rating."""
    booking = db.get(PartnerBooking, booking_id)
    if booking is None or booking.traveller_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if not reviews.reviewable(booking):
        raise HTTPException(status.HTTP_409_CONFLICT, "You can rate a place once your accepted booking has started")
    review = db.scalar(select(PartnerReview).where(PartnerReview.booking_id == booking.id))
    if review is None:
        review = PartnerReview(business_id=booking.business_id, traveller_id=user.id, booking_id=booking.id,
                               rating=data.rating, comment=data.comment)
        db.add(review)
    else:
        review.rating, review.comment = data.rating, data.comment
    db.commit()
    db.refresh(review)
    return _out(booking, db.get(PartnerBusiness, booking.business_id).name, review, db.get(BookingCancellation, booking.id))

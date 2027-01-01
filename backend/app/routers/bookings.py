"""The traveller's side of partner bookings: ask, list, cancel and rate. The partner answers in routers/partners.py."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import booking_news, reviews
from ..availability import Availability, open_on, price, units_needed
from ..database import get_db
from ..models import PartnerBooking, PartnerBusiness, PartnerReview, PartnerService, Trip, User
from ..partner_schemas import BookingIn, ReviewIn, TravellerBookingOut
from ..security import require_traveller

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


EXTRA = ("business_name", "reviewable", "review_rating", "review_comment")


def _out(b: PartnerBooking, name: str, review: PartnerReview | None = None) -> TravellerBookingOut:
    return TravellerBookingOut(
        **{k: getattr(b, k) for k in TravellerBookingOut.model_fields if k not in EXTRA},
        business_name=name, reviewable=reviews.reviewable(b),
        review_rating=review.rating if review else None, review_comment=review.comment if review else "",
    )


@router.get("", response_model=list[TravellerBookingOut])
def my_bookings(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    booking_news.close_unanswered(db, PartnerBooking.traveller_id == user.id)
    rows = db.execute(select(PartnerBooking, PartnerBusiness.name, PartnerReview)
                      .join(PartnerBusiness, PartnerBusiness.id == PartnerBooking.business_id)
                      .outerjoin(PartnerReview, PartnerReview.booking_id == PartnerBooking.id)
                      .where(PartnerBooking.traveller_id == user.id).order_by(PartnerBooking.id.desc())).all()
    return [_out(b, name, r) for b, name, r in rows]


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
    if data.start_date < date.today():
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
def cancel_booking(booking_id: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    booking = db.get(PartnerBooking, booking_id)
    if booking is None or booking.traveller_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if booking.status not in ("pending", "accepted"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"This booking is already {booking.status}")
    booking.status = "cancelled"
    db.commit()
    db.refresh(booking)
    return _out(booking, db.get(PartnerBusiness, booking.business_id).name)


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
    return _out(booking, db.get(PartnerBusiness, booking.business_id).name, review)

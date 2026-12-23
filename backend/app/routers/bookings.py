"""The traveller's side of partner bookings: ask, list, cancel. The partner answers in routers/partners.py."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..availability import Availability, price, units_needed
from ..database import get_db
from ..models import PartnerBooking, PartnerBusiness, PartnerService, Trip, User
from ..partner_schemas import BookingIn, TravellerBookingOut
from ..security import require_traveller

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


def _out(b: PartnerBooking, name: str) -> TravellerBookingOut:
    return TravellerBookingOut(**{k: getattr(b, k) for k in TravellerBookingOut.model_fields if k != "business_name"},
                               business_name=name)


@router.get("", response_model=list[TravellerBookingOut])
def my_bookings(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    rows = db.execute(select(PartnerBooking, PartnerBusiness.name)
                      .join(PartnerBusiness, PartnerBusiness.id == PartnerBooking.business_id)
                      .where(PartnerBooking.traveller_id == user.id).order_by(PartnerBooking.id.desc())).all()
    return [_out(b, name) for b, name in rows]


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

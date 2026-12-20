import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Trip, User, UserPreferences
from ..planner.service import plan_trip
from ..schemas import PlanOptions, TripIn, TripOut
from ..security import get_current_user

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/trips", tags=["trips"])


def _own_trip(trip_id: int, user: User, db: Session) -> Trip:
    trip = db.get(Trip, trip_id)
    # Someone else's trip gets the same 404 as a missing one, so ids cannot be probed
    if trip is None or trip.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Trip not found")
    return trip


@router.get("", response_model=list[TripOut])
def list_trips(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(Trip).where(Trip.user_id == user.id).order_by(Trip.start_date, Trip.id)).all()


@router.post("", response_model=TripOut, status_code=status.HTTP_201_CREATED)
def create_trip(data: TripIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    trip = Trip(user_id=user.id, **data.model_dump())
    trip.title = trip.title.strip()
    db.add(trip)
    db.commit()
    db.refresh(trip)
    return trip


@router.get("/{trip_id}", response_model=TripOut)
def get_trip(trip_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _own_trip(trip_id, user, db)


@router.put("/{trip_id}", response_model=TripOut)
def update_trip(trip_id: int, data: TripIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    trip = _own_trip(trip_id, user, db)
    for field, value in data.model_dump().items():
        setattr(trip, field, value)
    trip.title = trip.title.strip()
    db.commit()
    db.refresh(trip)
    return trip


@router.delete("/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trip(trip_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_own_trip(trip_id, user, db))
    db.commit()


@router.post("/{trip_id}/plan")
def plan(trip_id: int, options: PlanOptions | None = None, user: User = Depends(get_current_user),
         db: Session = Depends(get_db)):
    """Route options, weather, predicted cost and a day-by-day plan for a saved trip.

    Each outside service (Google Routes, Open-Meteo, Gemini) falls back to built-in estimates when
    its key is missing or it fails, and the response's `sources` says which one was used.
    """
    trip = _own_trip(trip_id, user, db)
    options = options or PlanOptions()
    prefs = db.get(UserPreferences, user.id)
    style = options.travel_style or (prefs.travel_style if prefs else "comfort")
    try:
        return plan_trip(trip, style, options.vehicle, options.departure_time)
    except FileNotFoundError as exc:
        log.exception("Budget model missing")
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The cost model is not available on the server") from exc

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .. import ai_pool, limits, plan_watch
from ..config import get_settings
from ..database import get_db
from ..dates import check_trip_dates, today
from ..models import PartnerRecommendation, Trip, TripPlan, User, UserPreferences
from ..planner import feasibility, places
from ..planner.service import plan_trip
from ..schemas import PlanOptions, TripIn, TripOut
from ..security import require_traveller

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/trips", tags=["trips"])

# Trip fields the plan depends on; changing any of them drops the saved plan
PLAN_FIELDS = ("start_city", "destinations", "start_date", "end_date", "travelers", "transport", "budget_lkr", "interests")


def _own_trip(trip_id: int, user: User, db: Session) -> Trip:
    trip = db.get(Trip, trip_id)
    # Someone else's trip gets the same 404 as a missing one, so ids cannot be probed
    if trip is None or trip.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Trip not found")
    return trip



def _check_dates(data: TripIn, trip: Trip | None = None) -> None:
    try:
        check_trip_dates(data.start_date, data.end_date, trip and trip.start_date, trip and trip.end_date)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("", response_model=list[TripOut])
def list_trips(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    return db.scalars(select(Trip).where(Trip.user_id == user.id).order_by(Trip.start_date, Trip.id)).all()


@router.post("", response_model=TripOut, status_code=status.HTTP_201_CREATED)
def create_trip(data: TripIn, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    _check_dates(data)
    trip = Trip(user_id=user.id, **data.model_dump())
    trip.title = trip.title.strip()
    db.add(trip)
    db.commit()
    db.refresh(trip)
    return trip


@router.get("/plan-usage")
def plan_usage(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Trip plans left today; both null when there is no limit."""
    return limits.plan_usage(db, user.id)


@router.get("/{trip_id}", response_model=TripOut)
def get_trip(trip_id: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    return _own_trip(trip_id, user, db)


@router.put("/{trip_id}", response_model=TripOut)
def update_trip(trip_id: int, data: TripIn, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    trip = _own_trip(trip_id, user, db)
    _check_dates(data, trip)
    new = data.model_dump()
    # A saved plan no longer fits once the route, dates, group, budget or interests change
    if any(getattr(trip, f) != new[f] for f in PLAN_FIELDS):
        saved = db.get(TripPlan, trip.id)
        if saved is not None:
            db.delete(saved)
        db.execute(delete(PartnerRecommendation).where(PartnerRecommendation.trip_id == trip.id))
    for field, value in new.items():
        setattr(trip, field, value)
    trip.title = trip.title.strip()
    db.commit()
    db.refresh(trip)
    return trip


@router.delete("/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trip(trip_id: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    db.delete(_own_trip(trip_id, user, db))
    db.commit()


@router.post("/{trip_id}/plan")
async def plan(trip_id: int, options: PlanOptions | None = None, user: User = Depends(require_traveller),
               db: Session = Depends(get_db)):
    """Route options, weather, predicted cost and a day-by-day plan for a saved trip.

    Each outside service (Google Routes, Open-Meteo, Gemini) falls back to built-in estimates when
    its key is missing or it fails, and the response's `sources` says which one was used.
    429 when the user has no plans left today. When many people plan at once, it waits for its turn.
    """
    return await ai_pool.run(db, lambda: make_plan(trip_id, options, user, db))


def make_plan(trip_id: int, options: PlanOptions | None, user: User, db: Session) -> dict:
    trip = _own_trip(trip_id, user, db)
    if trip.end_date < today():
        raise HTTPException(status.HTTP_409_CONFLICT, "This trip is over, so it cannot be planned again.")
    options = options or PlanOptions()
    prefs = db.get(UserPreferences, user.id)
    style = options.travel_style or (prefs.travel_style if prefs else "comfort")
    user_id = user.id
    day = limits.use_plan(db, user_id)
    try:
        result = plan_trip(trip, style, options.vehicle, options.departure_time, db=db)
    except Exception as exc:
        limits.return_plan(db, user_id, day)
        if isinstance(exc, FileNotFoundError):
            log.exception("Budget model missing")
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The cost model is not available on the server") from exc
        raise
    # Keep it, so the plan is still there after a refresh (replaces any earlier plan)
    saved = db.get(TripPlan, trip.id)
    if saved is None:
        saved = TripPlan(trip_id=trip.id, plan=result, options=options.model_dump())
        db.add(saved)
    else:
        saved.plan, saved.options = result, options.model_dump()
    # So partners can see how many trips their services are in
    db.execute(delete(PartnerRecommendation).where(PartnerRecommendation.trip_id == trip.id))
    for service_id in {p["service_id"] for p in result["partners"]["picks"]}:
        db.add(PartnerRecommendation(trip_id=trip.id, service_id=service_id))
    db.commit()
    return {**result, "options": options.model_dump(), "usage": limits.plan_usage(db, user_id)}


@router.get("/{trip_id}/plan")
def saved_plan(trip_id: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """The last plan made for this trip; 404 if none yet (or the trip changed since)."""
    trip = _own_trip(trip_id, user, db)
    saved = db.get(TripPlan, trip.id)
    if saved is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No plan yet")
    result = {**saved.plan, "options": saved.options}
    if "feasibility" not in result:  # saved before this check existed
        route = next(r for r in result["routes"] if r["id"] == result["recommended_route_id"])
        result["feasibility"] = feasibility.assess(trip.start_city, route["order"], route["legs"],
                                                   result["settings"]["trip_days"])
    return result


@router.get("/{trip_id}/nearby")
def nearby(trip_id: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Places to stay, eat and visit near each stop: verified YATHRA partners first (best rated), then
    Google Maps places where there are too few partners. Availability needs a saved plan, which fixes
    the day each stop is visited."""
    trip = _own_trip(trip_id, user, db)
    saved = db.get(TripPlan, trip.id)
    return places.nearby(db, trip, saved.plan if saved else None, get_settings().google_maps_api_key)


@router.get("/{trip_id}/plan/changes")
def plan_changes(trip_id: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)) -> list[dict]:
    """Weather and news that got worse since the plan was made, until the traveller decides: [{kind, text}]."""
    return plan_watch.waiting(db, _own_trip(trip_id, user, db).id)


@router.post("/{trip_id}/plan/keep", status_code=status.HTTP_204_NO_CONTENT)
def keep_plan(trip_id: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """The traveller saw the changes and keeps the plan as it is."""
    plan_watch.keep_plan(db, _own_trip(trip_id, user, db).id)

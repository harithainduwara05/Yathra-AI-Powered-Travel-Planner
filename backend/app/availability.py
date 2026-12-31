"""Partner prices and free places, shared by bookings and the trip planner so both always agree."""

import math
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import PartnerBlock, PartnerBooking, PartnerBusiness, PartnerService


def occupied_days(unit: str, start: date, end: date) -> list[date]:
    """Days a booking uses: nights exclude the check-out day; vehicle days include both ends."""
    if unit == "night":
        n = (end - start).days
    elif unit == "day":
        n = (end - start).days + 1
    else:
        n = 1
    return [start + timedelta(days=i) for i in range(n)]


def open_on(business: PartnerBusiness, day: date) -> bool:
    """Whether a visit, meal or vehicle hire can start on this day. Places to stay take guests every day."""
    return business.category == "accommodation" or day.weekday() not in (business.closed_days or [])


def units_needed(service: PartnerService, guests: int) -> int:
    return guests if service.unit == "person" else math.ceil(guests / service.capacity)


def price(service: PartnerService, start: date, end: date, guests: int) -> int:
    n = len(occupied_days(service.unit, start, end))
    return service.price_lkr * units_needed(service, guests) * n


class Availability:
    """Blocks and accepted bookings of some services between two dates, loaded once."""

    def __init__(self, db: Session, service_ids: list[int], start: date, end: date):
        self.used: dict[tuple[int, date], int] = defaultdict(int)
        self.blocks: dict[int, list[PartnerBlock]] = defaultdict(list)
        if not service_ids:
            return
        for b in db.scalars(select(PartnerBlock).where(
                PartnerBlock.service_id.in_(service_ids), PartnerBlock.end_date >= start, PartnerBlock.start_date <= end)):
            self.blocks[b.service_id].append(b)
        for b in db.scalars(select(PartnerBooking).where(
                PartnerBooking.service_id.in_(service_ids), PartnerBooking.status == "accepted",
                PartnerBooking.end_date >= start, PartnerBooking.start_date <= end)):
            for d in occupied_days(b.unit, b.start_date, b.end_date):
                self.used[b.service_id, d] += b.units

    def fits(self, service: PartnerService, start: date, end: date, guests: int) -> bool:
        days = occupied_days(service.unit, start, end)
        if any(b.start_date <= d <= b.end_date for b in self.blocks[service.id] for d in days):
            return False
        pool = service.capacity if service.unit == "person" else service.quantity
        need = units_needed(service, guests)
        return all(self.used[service.id, d] + need <= pool for d in days)

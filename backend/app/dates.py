"""Trips happen in Sri Lanka, so "today" is the day there, wherever the server or the traveller is."""

from datetime import date, datetime, timedelta, timezone

SRI_LANKA = timezone(timedelta(hours=5, minutes=30))


def today() -> date:
    return datetime.now(SRI_LANKA).date()


def check_trip_dates(start: date, end: date, old_start: date | None = None, old_end: date | None = None) -> None:
    """ValueError if a trip is put in the past. Dates it already has may stay, so old trips can still be edited."""
    if start < today() and start != old_start:
        raise ValueError("The start date has already passed. Choose today or a later date.")
    if end < today() and end != old_end:
        raise ValueError("The end date has already passed. Choose today or a later date.")

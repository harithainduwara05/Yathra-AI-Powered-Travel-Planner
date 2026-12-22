from datetime import date, datetime

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserPreferences(Base):
    """One row per user, created by onboarding. No row means onboarding is not done yet.

    A separate table (instead of new columns on users) so create_all can add it
    to an existing database without a migration.
    """

    __tablename__ = "user_preferences"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    home_city: Mapped[str] = mapped_column(String(40))
    interests: Mapped[list[str]] = mapped_column(JSON, default=list)
    travel_style: Mapped[str] = mapped_column(String(20))
    default_travelers: Mapped[int] = mapped_column(Integer, default=1)
    language: Mapped[str] = mapped_column(String(5), default="en")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Trip(Base):
    __tablename__ = "trips"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    start_city: Mapped[str] = mapped_column(String(40))
    destinations: Mapped[list[str]] = mapped_column(JSON)  # ordered destination slugs
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    travelers: Mapped[int] = mapped_column(Integer)
    budget_lkr: Mapped[int] = mapped_column(Integer)
    interests: Mapped[list[str]] = mapped_column(JSON, default=list)
    transport: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(20), default="planned")  # draft | planned
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class TripPlan(Base):
    """The last AI plan made for a trip, so it is still there after a refresh. One row per trip.

    Its own table (like user_preferences) so create_all adds it without a migration. Deleted when
    the trip's route, dates or group change, because the plan no longer fits.
    """

    __tablename__ = "trip_plans"

    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True)
    options: Mapped[dict] = mapped_column(JSON, default=dict)  # vehicle, departure_time, travel_style asked for
    plan: Mapped[dict] = mapped_column(JSON)  # the planner's full response
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


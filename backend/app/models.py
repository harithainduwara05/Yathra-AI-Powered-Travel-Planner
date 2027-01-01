from datetime import date, datetime

from sqlalchemy import (
    JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint, func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="traveller", server_default="traveller", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    # viewonly: the photo is changed in profile_photos.py only
    photo_row: Mapped["UserPhoto | None"] = relationship(lazy="joined", viewonly=True)

    @property
    def photo(self) -> str | None:
        return self.photo_row and self.photo_row.url


class UserPhoto(Base):
    """The profile picture. No row = none. Its own table, so create_all adds it without a migration."""

    __tablename__ = "user_photos"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    url: Mapped[str] = mapped_column(String(120))  # /uploads/people/….jpg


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


# ---- Partner site. All new tables, so create_all adds them to an existing database. ----

class PartnerBusiness(Base):
    """A partner's business. Owned by a partner account; one partner can own several."""

    __tablename__ = "partner_businesses"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(30), index=True)  # catalog.PARTNER_CATEGORIES
    description: Mapped[str] = mapped_column(Text, default="")
    phone: Mapped[str] = mapped_column(String(25))
    whatsapp: Mapped[str] = mapped_column(String(25), default="")
    email: Mapped[str] = mapped_column(String(255), default="")
    website: Mapped[str] = mapped_column(String(255), default="")
    languages: Mapped[list[str]] = mapped_column(JSON, default=list)
    address: Mapped[str] = mapped_column(String(255))
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    # Destination slugs served besides the ones near the pin (guides, vehicles, activities)
    service_areas: Mapped[list[str]] = mapped_column(JSON, default=list)
    open_time: Mapped[str] = mapped_column(String(5), default="")  # check-in time for accommodation
    close_time: Mapped[str] = mapped_column(String(5), default="")  # check-out time for accommodation
    closed_days: Mapped[list[int]] = mapped_column(JSON, default=list)  # 0 = Monday
    images: Mapped[list[str]] = mapped_column(JSON, default=list)  # first one is the cover
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | approved | rejected
    active: Mapped[bool] = mapped_column(Boolean, default=True)  # the owner can pause it
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PartnerDocument(Base):
    __tablename__ = "partner_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    business_id: Mapped[int] = mapped_column(ForeignKey("partner_businesses.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    filename: Mapped[str] = mapped_column(String(255))
    content: Mapped[bytes] = mapped_column(LargeBinary)


class PartnerService(Base):
    """One thing a business sells: a room type, a meal, a vehicle, a tour."""

    __tablename__ = "partner_services"

    id: Mapped[int] = mapped_column(primary_key=True)
    business_id: Mapped[int] = mapped_column(ForeignKey("partner_businesses.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    price_lkr: Mapped[int] = mapped_column(Integer)
    unit: Mapped[str] = mapped_column(String(10))  # night | day | person | group
    capacity: Mapped[int] = mapped_column(Integer)  # people per room/vehicle/group; per day when unit = person
    quantity: Mapped[int] = mapped_column(Integer, default=1)  # rooms, vehicles or groups at the same time
    interests: Mapped[list[str]] = mapped_column(JSON, default=list)
    features: Mapped[list[str]] = mapped_column(JSON, default=list)
    duration_hours: Mapped[float | None] = mapped_column(Float, default=None)
    km_per_day: Mapped[int | None] = mapped_column(Integer, default=None)  # vehicles: free km a day
    extra_km_lkr: Mapped[int | None] = mapped_column(Integer, default=None)
    images: Mapped[list[str]] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PartnerBlock(Base):
    """Dates (inclusive) on which a service cannot be booked."""

    __tablename__ = "partner_blocks"

    id: Mapped[int] = mapped_column(primary_key=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("partner_services.id", ondelete="CASCADE"), index=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    note: Mapped[str] = mapped_column(String(120), default="")


class PartnerBooking(Base):
    """A traveller's booking request. Name, unit and total are copied so later edits do not change it."""

    __tablename__ = "partner_bookings"

    id: Mapped[int] = mapped_column(primary_key=True)
    business_id: Mapped[int] = mapped_column(ForeignKey("partner_businesses.id", ondelete="CASCADE"), index=True)
    service_id: Mapped[int | None] = mapped_column(ForeignKey("partner_services.id", ondelete="SET NULL"), index=True)
    traveller_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id", ondelete="SET NULL"))
    service_name: Mapped[str] = mapped_column(String(120))
    unit: Mapped[str] = mapped_column(String(10))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)  # check-out day when unit = night
    guests: Mapped[int] = mapped_column(Integer)
    units: Mapped[int] = mapped_column(Integer)
    total_lkr: Mapped[int] = mapped_column(Integer)
    phone: Mapped[str] = mapped_column(String(25))
    message: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | accepted | declined | cancelled | expired
    reply: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class BookingCancellation(Base):
    """A traveller asked to cancel a booking the partner had accepted. The booking stays until the partner agrees."""

    __tablename__ = "booking_cancellations"

    booking_id: Mapped[int] = mapped_column(ForeignKey("partner_bookings.id", ondelete="CASCADE"), primary_key=True)
    status: Mapped[str] = mapped_column(String(10), default="open")  # open | approved | refused
    reason: Mapped[str] = mapped_column(Text, default="")  # from the traveller
    reply: Mapped[str] = mapped_column(Text, default="")  # from the partner
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PartnerRecommendation(Base):
    """Which services the current plan of a trip uses, so partners can see when the AI picks them."""

    __tablename__ = "partner_recommendations"
    __table_args__ = (UniqueConstraint("trip_id", "service_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), index=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("partner_services.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PartnerReview(Base):
    """A traveller's rating of a business, written after a stay or visit it accepted. One per booking,
    so only real customers rate and nobody can rate the same booking twice."""

    __tablename__ = "partner_reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    business_id: Mapped[int] = mapped_column(ForeignKey("partner_businesses.id", ondelete="CASCADE"), index=True)
    traveller_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("partner_bookings.id", ondelete="CASCADE"), unique=True)
    rating: Mapped[int] = mapped_column(Integer)  # 1 to 5
    comment: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PlanChange(Base):
    """Something that got worse after a plan was made (plan_watch.py). The traveller decides what to do about it."""

    __tablename__ = "plan_changes"

    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True)
    plan_of: Mapped[str] = mapped_column(String(40))  # the plan's generated_at; a newer plan starts again
    seen: Mapped[list] = mapped_column(JSON, default=list)  # keys already told, so nothing is told twice
    items: Mapped[list] = mapped_column(JSON, default=list)  # [{kind, text}] still waiting for the traveller
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Notification(Base):
    """Something a user should see under the bell on their dashboard."""

    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30))  # see booking_news.TRAVELLER
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text, default="")
    link: Mapped[str] = mapped_column(String(200), default="")
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class NewsItem(Base):
    """A news story from a Sri Lankan news feed, sorted by app/news.py into travel alerts or not.

    Every story read is kept (relevant or not) so it is classified only once. Only the headline, link,
    a short excerpt and YATHRA's own one-line advice are stored; the story stays on the publisher's site.
    """

    __tablename__ = "news_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    url: Mapped[str] = mapped_column(String(500), unique=True)
    title: Mapped[str] = mapped_column(String(300))
    source: Mapped[str] = mapped_column(String(60))
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    excerpt: Mapped[str] = mapped_column(Text, default="")
    relevant: Mapped[bool] = mapped_column(Boolean, default=False, index=True)  # affects travellers
    category: Mapped[str] = mapped_column(String(20), default="")  # news.CATEGORIES
    severity: Mapped[str] = mapped_column(String(10), default="low")  # low | medium | high
    destinations: Mapped[list[str]] = mapped_column(JSON, default=list)  # catalog slugs it affects
    nationwide: Mapped[bool] = mapped_column(Boolean, default=False)  # affects travel anywhere in the island
    advice: Mapped[str] = mapped_column(String(300), default="")  # one line for travellers
    classified_by: Mapped[str] = mapped_column(String(10), default="rules")  # gemini | rules
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LoginAttempt(Base):
    """A login that failed (or is being checked right now). Rows are deleted when they no longer count."""

    __tablename__ = "login_attempts"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    ip: Mapped[str] = mapped_column(String(45), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class LoginSession(Base):
    """The one login of a user that works. A new login takes its place, which ends the one before."""

    __tablename__ = "login_sessions"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    sid: Mapped[str] = mapped_column(String(32))  # also in the token
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AccountClosure(Base):
    """The user asked to close the account. From `closes_at` on nobody can log in to it (closing.py).

    Nothing is removed: the account and its data stay in the tables. Undoing in time removes this row.
    """

    __tablename__ = "account_closures"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    status: Mapped[str] = mapped_column(String(12), default="waiting")  # waiting | terminated
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    closes_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class EmailCode(Base):
    """A sign-up code sent to an email address. Deleted once used, or when it no longer counts."""

    __tablename__ = "email_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    ip: Mapped[str] = mapped_column(String(45), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    tries: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class EmailProof(Base):
    """This user showed that the email is theirs: with a code, or by logging in with Google (then google_sub,
    Google's id for the person, is set). No row = the account is from before emails were checked."""

    __tablename__ = "email_proofs"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    google_sub: Mapped[str | None] = mapped_column(String(255), unique=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ChatUsage(Base):
    """How many messages a user sent to YATHRA AI on a day (Sri Lanka time)."""

    __tablename__ = "chat_usage"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    messages: Mapped[int] = mapped_column(Integer, default=0)


class PlanUsage(Base):
    """How many AI trip plans a user made on a day (Sri Lanka time)."""

    __tablename__ = "plan_usage"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    plans: Mapped[int] = mapped_column(Integer, default=0)

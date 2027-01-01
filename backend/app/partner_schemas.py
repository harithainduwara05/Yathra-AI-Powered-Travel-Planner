"""Request and response models of the partner site and bookings."""

import base64
import binascii
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator
from pydantic_core import PydanticCustomError

from .catalog import PARTNER_CATEGORIES, PARTNER_FEATURES, PARTNER_LANGUAGES
from .schemas import Interest, _check_slug, _dedupe

Category = Literal[tuple(PARTNER_CATEGORIES)]  # type: ignore[valid-type]
Feature = Literal[tuple(PARTNER_FEATURES)]  # type: ignore[valid-type]
Language = Literal[tuple(PARTNER_LANGUAGES)]  # type: ignore[valid-type]
Unit = Literal["night", "day", "person", "group"]
Phone = Annotated[str, Field(pattern=r"^\+?[0-9][0-9 ()-]{6,22}$")]


def _check_digits(v: str) -> str:
    if not 7 <= sum(c.isdigit() for c in v) <= 15:
        raise PydanticCustomError("phone", "Enter a phone number with 7 to 15 digits.")
    return v


OptionalPhone = Annotated[str, Field(pattern=r"^(\+?[0-9][0-9 ()-]{6,22})?$")]
Clock = Annotated[str, Field(pattern=r"^(([01]\d|2[0-3]):[0-5]\d)?$")]
Name = Annotated[str, Field(min_length=2, max_length=120)]
MAX_IMAGES = 8


def _check_website(v: str) -> str:
    if v and not v.startswith(("http://", "https://")):
        raise ValueError("The website must start with http:// or https://")
    return v


class _Trimmed(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class ServiceIn(_Trimmed):
    name: Name
    description: str = Field(default="", max_length=1500)
    price_lkr: int = Field(ge=1, le=10_000_000)
    unit: Unit
    capacity: int = Field(ge=1, le=500)
    quantity: int = Field(default=1, ge=1, le=500)
    interests: list[Interest] = Field(default_factory=list)
    features: list[Feature] = Field(default_factory=list)
    duration_hours: float | None = Field(default=None, gt=0, le=72)
    km_per_day: int | None = Field(default=None, ge=1, le=2000)
    extra_km_lkr: int | None = Field(default=None, ge=0, le=10_000)
    images: list[str] = Field(default_factory=list, max_length=MAX_IMAGES)
    active: bool = True

    _lists = field_validator("interests", "features", "images")(_dedupe)


class BusinessIn(_Trimmed):
    name: Name
    category: Category
    description: str = Field(default="", max_length=3000)
    phone: Phone
    whatsapp: OptionalPhone = ""
    email: EmailStr | Literal[""] = ""
    website: Annotated[str, Field(max_length=255), AfterValidator(_check_website)] = ""
    languages: list[Language] = Field(default_factory=list)
    address: str = Field(min_length=3, max_length=255)
    # Sri Lanka's bounding box
    lat: float = Field(ge=5.8, le=9.95)
    lon: float = Field(ge=79.4, le=82.0)
    service_areas: list[str] = Field(default_factory=list)
    open_time: Clock = ""
    close_time: Clock = ""
    closed_days: list[Annotated[int, Field(ge=0, le=6)]] = Field(default_factory=list)
    images: list[str] = Field(default_factory=list, max_length=MAX_IMAGES)
    active: bool = True

    _lists = field_validator("languages", "closed_days", "images")(_dedupe)

    @field_validator("service_areas")
    @classmethod
    def _areas(cls, v: list[str]) -> list[str]:
        return _dedupe([_check_slug(s) for s in v])


class GuideDocument(_Trimmed):
    filename: str = Field(min_length=1, max_length=255)
    content: str = Field(min_length=1, max_length=2_796_204)

    @field_validator("content")
    @classmethod
    def _document(cls, value: str) -> str:
        try:
            decoded = base64.b64decode(value, validate=True)
        except (ValueError, binascii.Error) as exc:
            raise ValueError("Invalid document encoding.") from exc
        if not decoded or len(decoded) > 2 * 1024 * 1024:
            raise ValueError("Documents must be nonempty and at most 2 MB.")
        return value


class BusinessCreate(BusinessIn):
    service: ServiceIn  # a business always starts with one service, so the planner can use it at once
    guide_credential: GuideDocument | None = None
    guide_business_registration: GuideDocument | None = None

    @model_validator(mode="after")
    def _guide_documents(self):
        if self.category == "guide" and self.guide_credential is None:
            raise ValueError("Please provide your applicable guide credential.")
        return self


class BlockIn(_Trimmed):
    start_date: date
    end_date: date
    note: str = Field(default="", max_length=120)

    @model_validator(mode="after")
    def _dates(self):
        if self.end_date < self.start_date:
            raise ValueError("The end date must be on or after the start date")
        return self


class BlockOut(BlockIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ServiceOut(ServiceIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    business_id: int
    blocks: list[BlockOut] = Field(default_factory=list)
    recommended: int = 0  # trips whose current plan uses this service


class RatingOut(BaseModel):
    average: float
    count: int


class NearestPlace(BaseModel):
    slug: str
    name: str
    distance_km: float
    in_range: bool  # close enough for the planner to match by location alone


class BusinessOut(BusinessIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    status: str
    created_at: datetime
    nearest: NearestPlace
    rating: RatingOut | None = None  # None until the first review
    services: list[ServiceOut] = Field(default_factory=list)


class BookingIn(_Trimmed):
    service_id: int
    trip_id: int | None = None
    start_date: date
    end_date: date | None = None  # defaults to the start date for services priced per person or group
    guests: int = Field(ge=1, le=500)
    phone: Annotated[Phone, AfterValidator(_check_digits)]
    message: str = Field(default="", max_length=1000)


class CancelIn(_Trimmed):
    reason: str = Field(default="", max_length=1000)


class CancellationReply(_Trimmed):
    approve: bool
    reply: str = Field(default="", max_length=1000)


class CancellationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    status: str  # open | approved | refused
    reason: str
    reply: str


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    business_id: int
    service_id: int | None
    trip_id: int | None
    service_name: str
    unit: str
    start_date: date
    end_date: date
    guests: int
    units: int
    total_lkr: int
    phone: str
    message: str
    status: str
    reply: str
    created_at: datetime
    reply_by: datetime | None = None  # only while the partner has not answered
    cancellation: CancellationOut | None = None


class PartnerBookingOut(BookingOut):
    traveller_name: str
    traveller_photo: str | None = None


class TravellerBookingOut(BookingOut):
    business_name: str
    reviewable: bool = False  # accepted and started, so the traveller may rate it
    review_rating: int | None = None
    review_comment: str = ""


class ReviewIn(_Trimmed):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=1000)


class ReviewOut(BaseModel):
    id: int
    rating: int
    comment: str
    author: str
    author_photo: str | None = None
    created_at: str | None
    service_name: str | None = None


class BookingReply(_Trimmed):
    status: Literal["accepted", "declined"]
    reply: str = Field(default="", max_length=1000)

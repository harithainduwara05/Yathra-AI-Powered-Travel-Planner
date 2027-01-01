import unicodedata
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator
from pydantic_core import PydanticCustomError

from .catalog import DESTINATION_BY_SLUG, INTERESTS


UserRole = Literal["traveller", "partner"]


def _check_password(v: str) -> str:
    if len(v) < 8 or not any(c.isupper() for c in v) or not any(c.islower() for c in v):
        raise PydanticCustomError(
            "weak_password", "The password needs at least 8 characters, one uppercase letter and one lowercase letter.")
    return v


# For passwords being chosen; logging in accepts any. bcrypt only uses the first 72 bytes.
NewPassword = Annotated[str, Field(max_length=72), AfterValidator(_check_password)]


def _check_name(v: str) -> str:
    v = " ".join(v.split())
    # Letters with their vowel signs, in any language (Sinhala also joins letters with U+200C and U+200D)
    kinds = [unicodedata.category(c)[0] for c in v if c not in " .'’-\u200c\u200d"]
    if kinds.count("L") < 2:
        raise PydanticCustomError("name", "Enter your name, with at least 2 letters.")
    if not set(kinds) <= {"L", "M"}:
        raise PydanticCustomError("name", "A name can only have letters, spaces, dots, hyphens and apostrophes.")
    return v


# A person's name, as they type it. Names that come from Google are kept as they are.
PersonName = Annotated[str, Field(max_length=120), AfterValidator(_check_name)]


class UserCreate(BaseModel):
    full_name: PersonName
    email: EmailStr
    password: NewPassword
    role: UserRole = "traveller"
    code: str | None = Field(default=None, max_length=10)  # from the email; needed when SMTP is set up


class EmailCodeIn(BaseModel):
    email: EmailStr


class EmailCodeOut(BaseModel):
    required: bool  # False = no code was sent and none is needed
    resend_seconds: int = 0
    expires_minutes: int = 0


class ResetCodeIn(BaseModel):
    email: EmailStr
    code: str = Field(max_length=10)


class ResetCodeOut(BaseModel):
    reset_token: str


class PasswordReset(BaseModel):
    reset_token: str = Field(max_length=1000)
    new_password: NewPassword


class PasswordResetOut(BaseModel):
    role: UserRole  # tells the site which login page to open


class UserLogin(BaseModel):
    email: EmailStr
    password: str
    role: UserRole | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    role: UserRole = "traveller"
    photo: str | None = None  # profile picture, /uploads/…
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---- Profile and preferences ----

Interest = Literal[tuple(INTERESTS)]  # type: ignore[valid-type]


def _check_slug(slug: str) -> str:
    if slug not in DESTINATION_BY_SLUG:
        raise ValueError(f"Unknown destination: {slug}")
    return slug


def _dedupe(items: list) -> list:
    return list(dict.fromkeys(items))


class PreferencesIn(BaseModel):
    home_city: str
    interests: list[Interest] = Field(default_factory=list, max_length=len(INTERESTS))
    travel_style: Literal["budget", "comfort", "luxury"] = "comfort"
    default_travelers: int = Field(default=1, ge=1, le=50)
    language: Literal["en", "si", "ta"] = "en"

    _home = field_validator("home_city")(_check_slug)
    _interests = field_validator("interests")(_dedupe)


class PreferencesOut(PreferencesIn):
    model_config = ConfigDict(from_attributes=True)


class ProfileOut(BaseModel):
    user: UserOut
    preferences: PreferencesOut | None


class ProfileUpdate(BaseModel):
    full_name: PersonName


class AccountCode(BaseModel):
    code: str | None = Field(default=None, max_length=10)  # from the email; not needed when the server sends none


class DeleteToken(BaseModel):
    delete_token: str = Field(max_length=1000)


class AccountClosing(BaseModel):
    closes_at: datetime


class KeepToken(BaseModel):
    keep_token: str = Field(max_length=1000)


class KeepIn(KeepToken):
    code: str | None = Field(default=None, max_length=10)


class KeepOffer(KeepToken):
    """Instead of a login, while the account waits to be deleted."""

    email: EmailStr
    closes_at: datetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    kind: str
    title: str
    body: str
    link: str
    read: bool
    created_at: datetime


class NotificationsOut(BaseModel):
    items: list[NotificationOut]
    unread: int


class PasswordChange(BaseModel):
    current_password: str
    new_password: NewPassword


class NewToken(BaseModel):
    access_token: str


# ---- Trips ----

class TripIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    start_city: str
    destinations: list[str] = Field(min_length=1, max_length=12)
    start_date: date
    end_date: date
    travelers: int = Field(ge=1, le=50)
    budget_lkr: int = Field(ge=0, le=100_000_000)
    interests: list[Interest] = Field(default_factory=list, max_length=len(INTERESTS))
    transport: Literal["private_vehicle", "public_transport", "train", "mixed"] = "mixed"
    status: Literal["draft", "planned"] = "planned"
    notes: str = Field(default="", max_length=2000)

    _start = field_validator("start_city")(_check_slug)

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        return " ".join(v.split()) or "My trip"

    _interests = field_validator("interests")(_dedupe)

    @field_validator("destinations")
    @classmethod
    def _check_destinations(cls, v: list[str]) -> list[str]:
        return _dedupe([_check_slug(s) for s in v])

    @model_validator(mode="after")
    def _check_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("The end date must be on or after the start date")
        if (self.end_date - self.start_date).days > 60:
            raise ValueError("A trip can be at most 60 days long")
        return self


class TripOut(TripIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime


# ---- Trip planner ----

VEHICLE_SUBTYPES = ("Three_Wheeler", "Mini_Car", "Sedan_Car", "Compact_SUV", "Luxury_4x4_Jeep",
                    "Flat_Roof_Van", "High_Roof_Van")


class PlanOptions(BaseModel):
    """Optional overrides; by default the planner picks the vehicle and leaves at 07:00."""

    vehicle: Literal[VEHICLE_SUBTYPES] | None = None  # type: ignore[valid-type]
    departure_time: str = Field(default="07:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    travel_style: Literal["budget", "comfort", "luxury"] | None = None

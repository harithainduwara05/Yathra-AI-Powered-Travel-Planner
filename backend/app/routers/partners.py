"""The partner site: a user's businesses, services, photos, blocked dates and booking requests."""

import base64
import io
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from .. import booking_news, reviews
from ..availability import Availability
from ..catalog import PARTNER_CATEGORIES
from ..config import get_settings
from ..database import get_db
from ..dates import today
from ..models import (
    BookingCancellation, PartnerBlock, PartnerBooking, PartnerBusiness, PartnerDocument, PartnerRecommendation, PartnerReview,
    PartnerService, User,
)
from ..partner_schemas import (
    BlockIn, BlockOut, BookingReply, BusinessCreate, BusinessIn, BusinessOut, CancellationReply, NearestPlace,
    PartnerBookingOut, RatingOut, ReviewOut, ServiceIn, ServiceOut,
)
from ..planner.partners import MATCH_RADIUS_KM, nearest_destination
from ..security import require_partner

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/partners", tags=["partners"])

MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 50_000_000
MAX_IMAGE_SIDE = 1600
MAX_FILES_PER_USER = 300


def _not_found(what: str) -> HTTPException:
    # Someone else's record gets the same 404 as a missing one, so ids cannot be probed
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


def _own_business(business_id: int, user: User, db: Session) -> PartnerBusiness:
    b = db.get(PartnerBusiness, business_id)
    if b is None or b.user_id != user.id:
        raise _not_found("Business")
    return b


def _own_service(service_id: int, user: User, db: Session) -> tuple[PartnerService, PartnerBusiness]:
    s = db.get(PartnerService, service_id)
    b = s and db.get(PartnerBusiness, s.business_id)
    if s is None or b.user_id != user.id:
        raise _not_found("Service")
    return s, b


def _check_service(data: ServiceIn, category: str) -> None:
    units = PARTNER_CATEGORIES[category]["units"]
    if data.unit not in units:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"This category is priced per {' or '.join(units)}")


# ---------- Photos ----------

def _image_prefix(user: User) -> str:
    return f"/uploads/partners/{user.id}/"


def _check_images(images: list[str], user: User) -> None:
    """Only this user's own uploads can be used, so a listing can never point at someone else's URL."""
    prefix = _image_prefix(user)
    for url in images:
        name = url.removeprefix(prefix)
        if not url.startswith(prefix) or "/" in name or not (get_settings().upload_path / "partners" / str(user.id) / name).is_file():
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown photo. Please upload it again.")


def _delete_unused(images: list[str], user: User, db: Session) -> None:
    """Delete photo files that none of the user's businesses or services use any more."""
    businesses = db.scalars(select(PartnerBusiness).where(PartnerBusiness.user_id == user.id)).all()
    services = db.scalars(select(PartnerService).where(PartnerService.business_id.in_([b.id for b in businesses]))).all()
    in_use = {url for item in [*businesses, *services] for url in item.images}
    for url in set(images) - in_use:
        if url.startswith(_image_prefix(user)):
            (get_settings().upload_path / "partners" / str(user.id) / url.rsplit("/", 1)[1]).unlink(missing_ok=True)


@router.post("/images", status_code=status.HTTP_201_CREATED)
def upload_image(file: UploadFile, user: User = Depends(require_partner)):
    """Save one photo and return its URL. It is decoded and saved again as JPEG, which proves it is
    an image and drops hidden data such as the GPS position phones add."""
    raw = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Photos can be at most 8 MB")
    folder = get_settings().upload_path / "partners" / str(user.id)
    folder.mkdir(parents=True, exist_ok=True)
    if sum(1 for _ in folder.iterdir()) >= MAX_FILES_PER_USER:
        raise HTTPException(status.HTTP_409_CONFLICT, "You have reached the photo limit. Remove some photos first.")
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as img:
            if img.width * img.height > MAX_IMAGE_PIXELS:
                raise ValueError("too many pixels")
            img = ImageOps.exif_transpose(img).convert("RGB")
            img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
            out = io.BytesIO()
            img.save(out, "JPEG", quality=84, optimize=True)
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError, SyntaxError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please upload a JPG, PNG or WebP photo") from exc
    name = f"{uuid.uuid4().hex}.jpg"
    (folder / name).write_bytes(out.getvalue())
    return {"url": _image_prefix(user) + name}


# ---------- Businesses ----------

def _business_out(businesses: list[PartnerBusiness], db: Session) -> list[BusinessOut]:
    ids = [b.id for b in businesses]
    services = db.scalars(select(PartnerService).where(PartnerService.business_id.in_(ids)).order_by(PartnerService.id)).all()
    sids = [s.id for s in services]
    blocks = db.scalars(select(PartnerBlock).where(
        PartnerBlock.service_id.in_(sids), PartnerBlock.end_date >= today()).order_by(PartnerBlock.start_date)).all()
    counts = dict(db.execute(select(PartnerRecommendation.service_id, func.count()).where(
        PartnerRecommendation.service_id.in_(sids)).group_by(PartnerRecommendation.service_id)).all())
    ratings = reviews.summaries(db, ids)
    out = []
    for b in businesses:
        near, km = nearest_destination(b.lat, b.lon)
        fields = {k: getattr(b, k) for k in BusinessOut.model_fields if k not in ("nearest", "services", "rating")}
        out.append(BusinessOut(
            **fields,
            nearest=NearestPlace(slug=near["slug"], name=near["name"], distance_km=round(km, 1), in_range=km <= MATCH_RADIUS_KM),
            rating=RatingOut(**ratings[b.id]) if b.id in ratings else None,
            services=[ServiceOut(
                **{k: getattr(s, k) for k in ServiceOut.model_fields if k not in ("blocks", "recommended")},
                blocks=[BlockOut.model_validate(x) for x in blocks if x.service_id == s.id],
                recommended=counts.get(s.id, 0),
            ) for s in services if s.business_id == b.id],
        ))
    return out


@router.get("/businesses", response_model=list[BusinessOut])
def my_businesses(user: User = Depends(require_partner), db: Session = Depends(get_db)):
    rows = db.scalars(select(PartnerBusiness).where(PartnerBusiness.user_id == user.id).order_by(PartnerBusiness.id)).all()
    return _business_out(list(rows), db)


@router.post("/businesses", response_model=BusinessOut, status_code=status.HTTP_201_CREATED)
def create_business(data: BusinessCreate, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    """Join as a partner: the business and its first service are saved together."""
    _check_service(data.service, data.category)
    _check_images(data.images + data.service.images, user)
    b = PartnerBusiness(user_id=user.id, status="approved" if get_settings().partner_auto_approve else "pending",
                        **data.model_dump(exclude={"service", "guide_credential", "guide_business_registration"}))
    db.add(b)
    db.flush()
    if data.category == "guide":
        for kind, document in (("guide_credential", data.guide_credential),
                               ("business_registration", data.guide_business_registration)):
            if document:
                db.add(PartnerDocument(business_id=b.id, kind=kind, filename=document.filename,
                                       content=base64.b64decode(document.content)))
    db.add(PartnerService(business_id=b.id, **data.service.model_dump()))
    db.commit()
    db.refresh(b)
    return _business_out([b], db)[0]


@router.put("/businesses/{business_id}", response_model=BusinessOut)
def update_business(business_id: int, data: BusinessIn, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    b = _own_business(business_id, user, db)
    if data.category != b.category:
        # Its services are priced for the old category
        raise HTTPException(status.HTTP_409_CONFLICT, "The category cannot be changed. Add another business instead.")
    _check_images(data.images, user)
    old = list(b.images)
    for field, value in data.model_dump().items():
        setattr(b, field, value)
    db.commit()
    db.refresh(b)
    _delete_unused(old, user, db)
    return _business_out([b], db)[0]


# ---------- Services ----------

@router.post("/businesses/{business_id}/services", response_model=ServiceOut, status_code=status.HTTP_201_CREATED)
def create_service(business_id: int, data: ServiceIn, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    b = _own_business(business_id, user, db)
    _check_service(data, b.category)
    _check_images(data.images, user)
    s = PartnerService(business_id=b.id, **data.model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


@router.put("/services/{service_id}", response_model=ServiceOut)
def update_service(service_id: int, data: ServiceIn, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    s, b = _own_service(service_id, user, db)
    _check_service(data, b.category)
    _check_images(data.images, user)
    old = list(s.images)
    for field, value in data.model_dump().items():
        setattr(s, field, value)
    db.commit()
    db.refresh(s)
    _delete_unused(old, user, db)
    return s


@router.delete("/services/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service(service_id: int, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    s, _ = _own_service(service_id, user, db)
    open_bookings = db.scalar(select(func.count()).select_from(PartnerBooking).where(
        PartnerBooking.service_id == s.id, PartnerBooking.status.in_(("pending", "accepted")),
        PartnerBooking.end_date >= today()))
    if open_bookings:
        raise HTTPException(status.HTTP_409_CONFLICT, "This service has open bookings. Pause it instead of deleting it.")
    old = list(s.images)
    db.delete(s)
    db.commit()
    _delete_unused(old, user, db)


@router.post("/services/{service_id}/blocks", response_model=BlockOut, status_code=status.HTTP_201_CREATED)
def block_dates(service_id: int, data: BlockIn, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    s, _ = _own_service(service_id, user, db)
    block = PartnerBlock(service_id=s.id, **data.model_dump())
    db.add(block)
    db.commit()
    db.refresh(block)
    return block


@router.delete("/blocks/{block_id}", status_code=status.HTTP_204_NO_CONTENT)
def unblock_dates(block_id: int, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    block = db.get(PartnerBlock, block_id)
    if block is None:
        raise _not_found("Blocked dates")
    _own_service(block.service_id, user, db)
    db.delete(block)
    db.commit()


# ---------- Bookings ----------

def _booking_out(b: PartnerBooking, traveller: User, cancellation: BookingCancellation | None = None) -> PartnerBookingOut:
    extra = ("traveller_name", "traveller_photo", "reply_by", "cancellation")
    return PartnerBookingOut(**{k: getattr(b, k) for k in PartnerBookingOut.model_fields if k not in extra},
                             traveller_name=traveller.full_name, traveller_photo=traveller.photo, cancellation=cancellation,
                             reply_by=booking_news.reply_by(b) if b.status == "pending" else None)


@router.get("/businesses/{business_id}/bookings", response_model=list[PartnerBookingOut])
def business_bookings(business_id: int, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    b = _own_business(business_id, user, db)
    booking_news.close_unanswered(db, PartnerBooking.business_id == b.id)
    rows = db.execute(select(PartnerBooking, User, BookingCancellation).join(User, User.id == PartnerBooking.traveller_id)
                      .outerjoin(BookingCancellation, BookingCancellation.booking_id == PartnerBooking.id)
                      .where(PartnerBooking.business_id == b.id).order_by(PartnerBooking.id.desc())).all()
    return [_booking_out(x, u, c) for x, u, c in rows]


@router.get("/businesses/{business_id}/reviews", response_model=list[ReviewOut])
def business_reviews(business_id: int, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    """What travellers said about this business, newest first."""
    b = _own_business(business_id, user, db)
    names = dict(db.execute(select(PartnerReview.id, PartnerBooking.service_name)
                            .join(PartnerBooking, PartnerBooking.id == PartnerReview.booking_id)
                            .where(PartnerReview.business_id == b.id)).all())
    return [ReviewOut(**r, service_name=names.get(r["id"])) for r in reviews.recent(db, b.id, limit=50)]


@router.post("/bookings/{booking_id}/reply", response_model=PartnerBookingOut)
def reply_to_booking(booking_id: int, data: BookingReply, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    booking = db.get(PartnerBooking, booking_id)
    if booking is None:
        raise _not_found("Booking")
    _own_business(booking.business_id, user, db)
    booking_news.close_unanswered(db, PartnerBooking.id == booking.id)
    # Lock the service first, so two requests accepted at the same moment cannot both take the last room
    service = db.scalar(select(PartnerService).where(PartnerService.id == booking.service_id).with_for_update())
    db.refresh(booking)
    if booking.status == "expired":
        raise HTTPException(status.HTTP_409_CONFLICT, "The time to answer has passed, so this request was cancelled")
    if booking.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This request is already {booking.status}")
    if data.status == "accepted":
        if booking.end_date < today():
            raise HTTPException(status.HTTP_409_CONFLICT, "These dates have already passed")
        free = service and Availability(db, [service.id], booking.start_date, booking.end_date).fits(
            service, booking.start_date, booking.end_date, booking.guests)
        if not free:
            raise HTTPException(status.HTTP_409_CONFLICT, "Those dates are full or blocked, so this cannot be accepted")
    elif not data.reply:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please give a reason, so the traveller knows why")
    # Only if the traveller has not cancelled it at this very moment
    done = db.execute(update(PartnerBooking).where(PartnerBooking.id == booking.id, PartnerBooking.status == "pending")
                      .values(status=data.status, reply=data.reply).execution_options(synchronize_session=False)).rowcount
    db.commit()
    db.refresh(booking)
    if not done:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This request is already {booking.status}")
    booking_news.tell_traveller(db, booking, booking.status, booking.reply)
    db.refresh(booking)
    return _booking_out(booking, db.get(User, booking.traveller_id))


@router.post("/bookings/{booking_id}/cancellation", response_model=PartnerBookingOut)
def answer_cancellation(booking_id: int, data: CancellationReply, user: User = Depends(require_partner), db: Session = Depends(get_db)):
    """The traveller asked to cancel a booking you accepted: agree, or keep it and say why."""
    booking = db.get(PartnerBooking, booking_id)
    if booking is None:
        raise _not_found("Booking")
    _own_business(booking.business_id, user, db)
    if not data.approve and not data.reply:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please give a reason, so the traveller knows why")
    done = db.execute(update(BookingCancellation)
                      .where(BookingCancellation.booking_id == booking.id, BookingCancellation.status == "open")
                      .values(status="approved" if data.approve else "refused", reply=data.reply)
                      .execution_options(synchronize_session=False)).rowcount
    if not done:
        raise HTTPException(status.HTTP_409_CONFLICT, "There is no open cancellation for this booking")
    if data.approve:
        booking.status = "cancelled"
    db.commit()
    db.refresh(booking)
    booking_news.tell_traveller(db, booking, "cancelled" if data.approve else "kept", data.reply)
    return _booking_out(booking, db.get(User, booking.traveller_id),
                        db.get(BookingCancellation, booking.id, populate_existing=True))

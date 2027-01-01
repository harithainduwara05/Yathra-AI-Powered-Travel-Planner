"""Profile pictures: checked, cut to a small square and kept in uploads/people, one per user."""

import io
import uuid

from fastapi import HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import get_settings
from .models import User, UserPhoto

MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 50_000_000
SIDE = 400
URL = "/uploads/people/"


def _square(raw: bytes) -> bytes:
    """A new JPEG, which proves it is an image and drops hidden data such as the GPS position phones add."""
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as img:
            if img.width * img.height > MAX_PIXELS:
                raise ValueError("too many pixels")
            img = ImageOps.exif_transpose(img).convert("RGBA")
            img = ImageOps.fit(img, (SIDE, SIDE), centering=(0.5, 0.4))  # faces are mostly above the middle
            page = Image.new("RGB", img.size, "white")  # see-through parts would turn black
            page.paste(img, mask=img.getchannel("A"))
            out = io.BytesIO()
            page.save(out, "JPEG", quality=86, optimize=True)
            return out.getvalue()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError, SyntaxError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please upload a JPG, PNG or WebP photo") from exc


def _delete_file(url: str | None) -> None:
    if url:
        (get_settings().upload_path / "people" / url.removeprefix(URL)).unlink(missing_ok=True)


def save(db: Session, user: User, file: UploadFile) -> None:
    """Replaces the picture the user had."""
    raw = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Photos can be at most 8 MB")
    picture = _square(raw)
    folder = get_settings().upload_path / "people"
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.jpg"  # a new name each time, so browsers never show the old picture
    (folder / name).write_bytes(picture)

    row = db.get(UserPhoto, user.id, with_for_update=True, populate_existing=True)
    old = row and row.url
    if row is None:
        db.add(UserPhoto(user_id=user.id, url=URL + name))
    else:
        row.url = URL + name
    try:
        db.commit()
    except IntegrityError:  # two first pictures at once
        db.rollback()
        _delete_file(URL + name)
        raise HTTPException(status.HTTP_409_CONFLICT, "Another photo was just saved. Please try again.")
    _delete_file(old)
    db.refresh(user)


def remove(db: Session, user: User) -> None:
    row = db.get(UserPhoto, user.id)
    if row is None:
        return
    url = row.url
    db.delete(row)
    db.commit()
    _delete_file(url)
    db.refresh(user)

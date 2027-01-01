"""Profile pictures: made small and clean, one per user, and shown to partners and next to reviews."""

import io
import os
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from fastapi import HTTPException, UploadFile  # noqa: E402
from PIL import Image  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import profile_photos, reviews  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.dates import today  # noqa: E402
from app.models import PartnerBooking, PartnerBusiness, PartnerReview, PartnerService, User  # noqa: E402
from app.routers import partners, profile  # noqa: E402
from app.schemas import UserOut  # noqa: E402


def photo(size=(900, 600), kind="JPEG", color="red", **save):
    out = io.BytesIO()
    Image.new("RGBA" if kind == "PNG" else "RGB", size, color).save(out, kind, **save)
    return out.getvalue()


class ProfilePhotoTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "people"
        settings = get_settings().model_copy(update={"upload_dir": folder.name})
        p = patch.object(profile_photos, "get_settings", lambda: settings)
        p.start()
        self.addCleanup(p.stop)
        self.db = Session(create_engine("sqlite://"), autoflush=False, expire_on_commit=False)
        self.addCleanup(self.db.close)
        Base.metadata.create_all(self.db.get_bind())
        self.ann = User(full_name="Ann Lee", email="ann@example.com", role="traveller", hashed_password="x")
        self.owner = User(full_name="Owner", email="owner@example.com", role="partner", hashed_password="x")
        self.db.add_all([self.ann, self.owner])
        self.db.commit()

    def upload(self, raw):
        return profile.upload_photo(UploadFile(io.BytesIO(raw)), user=self.ann, db=self.db).photo

    def files(self):
        return [p.name for p in self.folder.iterdir()] if self.folder.exists() else []

    def test_add_change_and_remove(self):
        self.assertIsNone(UserOut.model_validate(self.ann).photo)
        exif = Image.Exif()
        exif[0x010F] = "SecretPhone"
        first = self.upload(photo(exif=exif))
        self.assertEqual(self.files(), [first.removeprefix("/uploads/people/")])
        raw = (self.folder / self.files()[0]).read_bytes()
        self.assertNotIn(b"SecretPhone", raw)
        with Image.open(io.BytesIO(raw)) as img:
            self.assertEqual((img.size, img.format), ((400, 400), "JPEG"))
        second = self.upload(photo(kind="WEBP"))
        self.assertNotEqual(first, second)
        self.assertEqual(self.files(), [second.removeprefix("/uploads/people/")])  # the old file is gone
        self.assertEqual(UserOut.model_validate(self.ann).photo, second)
        for _ in range(2):  # removing twice is fine
            self.assertIsNone(profile.remove_photo(user=self.ann, db=self.db).photo)
        self.assertEqual(self.files(), [])

    def test_see_through_parts_become_white(self):
        self.upload(photo((50, 50), "PNG", (0, 0, 0, 0)))
        with Image.open(self.folder / self.files()[0]) as img:
            self.assertEqual(img.getpixel((200, 200)), (255, 255, 255))

    def test_bad_files_change_nothing(self):
        kept = self.upload(photo())
        with patch.object(profile_photos, "MAX_PIXELS", 100):
            bad = [(422, photo())]
            for code, raw in bad:
                with self.assertRaises(HTTPException) as e:
                    self.upload(raw)
                self.assertEqual(e.exception.status_code, code)
        for code, raw in ((422, b"<svg onload=alert(1)>"), (422, b""), (422, photo()[:300]), (422, photo(kind="GIF")), (413, b"x" * (8 * 1024 * 1024 + 1))):
            with self.assertRaises(HTTPException) as e:
                self.upload(raw)
            self.assertEqual(e.exception.status_code, code)
        self.assertEqual((self.ann.photo, len(self.files())), (kept, 1))

    def test_partners_and_reviews_show_it(self):
        url = self.upload(photo())
        shop = PartnerBusiness(user_id=self.owner.id, name="Home", category="accommodation", phone="0771234567", address="Ella", lat=6.8, lon=81, status="approved")
        self.db.add(shop)
        self.db.flush()
        room = PartnerService(business_id=shop.id, name="Room", price_lkr=1, unit="night", capacity=2)
        self.db.add(room)
        self.db.flush()
        b = PartnerBooking(business_id=shop.id, service_id=room.id, traveller_id=self.ann.id, service_name="Room", unit="night", start_date=today(),
                           end_date=today() + timedelta(days=1), guests=1, units=1, total_lkr=1, phone="0771234567", status="accepted")
        self.db.add(b)
        self.db.flush()
        self.db.add(PartnerReview(booking_id=b.id, business_id=shop.id, traveller_id=self.ann.id, rating=5, comment=""))
        self.db.commit()
        self.assertEqual(partners.business_bookings(shop.id, user=self.owner, db=self.db)[0].traveller_photo, url)
        self.assertEqual(partners.business_reviews(shop.id, user=self.owner, db=self.db)[0].author_photo, url)
        self.assertEqual(reviews.recent(self.db, shop.id)[0]["author_photo"], url)


if __name__ == "__main__":
    unittest.main()

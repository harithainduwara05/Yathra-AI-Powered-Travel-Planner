"""Create demo partner businesses and booking requests for local development.

Run from the backend folder with the venv active:
    python seed_demo_partners.py            # add them (skips when already there)
    python seed_demo_partners.py --remove   # delete the demo partner account and everything it owns

Every business is made up and has "(Demo)" in its name. Dev only: never run it against a real database.
"""

import shutil
import sys
from datetime import date, timedelta
from pathlib import Path

from sqlalchemy import select

from app.availability import price, units_needed
from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.models import PartnerBooking, PartnerBusiness, PartnerService, User
from app.security import hash_password
from seed_dummy_users import DUMMY_PASSWORD

PARTNER = ("Demo Partner", "partner@example.com")
TRAVELLER = ("Demo Traveller", "traveller@example.com")
PHOTOS = Path(__file__).resolve().parents[1] / "frontend" / "public" / "images"

# (business fields, photo, services)
BUSINESSES = [
    (dict(name="Ella Mist Homestay (Demo)", category="accommodation", address="Passara Road, Ella", lat=6.8712, lon=81.0489,
          description="Family-run homestay with valley views and a home-cooked breakfast.", open_time="13:00", close_time="11:00"),
     "partner-room.jpg", [
        dict(name="Double room", price_lkr=8500, unit="night", capacity=2, quantity=4, features=["wifi", "hot_water", "breakfast", "scenic_view"]),
        dict(name="Family room", price_lkr=14500, unit="night", capacity=4, quantity=2, features=["wifi", "hot_water", "breakfast", "family_friendly"])]),
    (dict(name="Village Rice & Curry (Demo)", category="restaurant", address="Main Street, Ella", lat=6.8745, lon=81.0462,
          description="Clay-pot rice and curry with vegetables from our own garden.", open_time="11:00", close_time="21:00", closed_days=[0]),
     "partner-food.jpg", [
        dict(name="Rice and curry lunch", price_lkr=1200, unit="person", capacity=40, interests=["food"], features=["sri_lankan", "vegetarian", "vegan"])]),
    (dict(name="Hill Trails Guide (Demo)", category="guide", address="Kithalella, Ella", lat=6.8610, lon=81.0520,
          description="Local hiking guide for Ella Rock and Little Adam's Peak.", service_areas=["nuwara-eliya"]),
     "partner-hike.jpg", [
        dict(name="Ella Rock sunrise hike", price_lkr=6500, unit="group", capacity=6, quantity=1, duration_hours=5,
             interests=["hiking", "nature", "photography"], features=["licensed_guide"])]),
    (dict(name="Lanka Wheels (Demo)", category="vehicle", address="Galle Road, Colombo 03", lat=6.9050, lon=79.8530,
          description="Cars with friendly drivers for island tours."),
     "partner-tuktuk.jpg", [
        dict(name="Sedan with driver", price_lkr=13500, unit="day", capacity=4, quantity=3, km_per_day=150, extra_km_lkr=75,
             features=["air_conditioning", "driver_included", "luggage_space"])]),
    (dict(name="Yala Jeep Safari (Demo)", category="activity", address="Palatupana, Yala", lat=6.2790, lon=81.4090,
          description="Half-day leopard safaris with an experienced tracker."),
     "partner-safari.jpg", [
        dict(name="Morning safari jeep", price_lkr=24000, unit="group", capacity=6, quantity=3, duration_hours=5,
             interests=["wildlife", "photography", "adventure"], features=["pickup"])]),
]
# (business index, service index, days from today, nights/days, guests, status, message)
BOOKINGS = [
    (0, 0, 12, 2, 2, "pending", "We arrive by the afternoon train. Is a late check-in fine?"),
    (0, 1, 25, 3, 4, "pending", "Two adults and two children."),
    (0, 0, 18, 1, 2, "accepted", ""),
    (2, 0, 13, 0, 2, "pending", "Could we start at 5 am?"),
]


def _user(db, name, email, role="traveller"):
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(full_name=name, email=email, hashed_password=hash_password(DUMMY_PASSWORD), role=role)
        db.add(user)
        db.flush()
    elif user.role != role:
        user.role = role
        db.flush()
    return user


def remove(db) -> None:
    user = db.scalar(select(User).where(User.email == PARTNER[1]))
    if user is None:
        print("nothing to remove")
        return
    shutil.rmtree(get_settings().upload_path / "partners" / str(user.id), ignore_errors=True)
    db.delete(user)  # the database cascades to businesses, services and bookings
    db.commit()
    print("removed the demo partner")


def main() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        if "--remove" in sys.argv:
            return remove(db)
        partner = _user(db, *PARTNER, role="partner")
        traveller = _user(db, *TRAVELLER, role="traveller")
        if db.scalar(select(PartnerBusiness.id).where(PartnerBusiness.user_id == partner.id)):
            print("skip: demo partners already exist")
            return
        folder = get_settings().upload_path / "partners" / str(partner.id)
        folder.mkdir(parents=True, exist_ok=True)
        made = []
        for fields, photo, services in BUSINESSES:
            shutil.copyfile(PHOTOS / photo, folder / photo)
            images = [f"/uploads/partners/{partner.id}/{photo}"]
            b = PartnerBusiness(user_id=partner.id, phone="+94 11 000 0000", languages=["en", "si"], images=images,
                                status="approved", **fields)
            db.add(b)
            db.flush()
            rows = [PartnerService(business_id=b.id, images=images, **s) for s in services]
            db.add_all(rows)
            db.flush()
            made.append((b, rows))
        for bi, si, offset, length, guests, status, message in BOOKINGS:
            b, s = made[bi][0], made[bi][1][si]
            start = date.today() + timedelta(days=offset)
            end = start + timedelta(days=length)
            db.add(PartnerBooking(
                business_id=b.id, service_id=s.id, traveller_id=traveller.id, service_name=s.name, unit=s.unit,
                start_date=start, end_date=end, guests=guests, units=units_needed(s, guests),
                total_lkr=price(s, start, end, guests), phone="+94 11 000 0000", message=message, status=status))
        db.commit()
    print(f"created {len(BUSINESSES)} demo businesses\nPartner login: {PARTNER[1]}\nTraveller login: {TRAVELLER[1]}\n"
          f"Password for both: {DUMMY_PASSWORD}")


if __name__ == "__main__":
    main()

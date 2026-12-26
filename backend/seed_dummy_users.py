"""Create dummy user accounts for local development.

Run from the backend folder with the venv active:
    python seed_dummy_users.py

Safe to run more than once: an email that already exists is skipped.
"""

from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.models import User
from app.security import hash_password

# Shared dev password for every dummy account (min 8 chars, per the signup rules).
DUMMY_PASSWORD = "Test@1234"

DUMMY_USERS = [
    ("Kasun Perera", "kasun@example.com"),
    ("Nimali Fernando", "nimali@example.com"),
    ("Tharindu Silva", "tharindu@example.com"),
    ("Sachini Jayawardena", "sachini@example.com"),
]


def main() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        for full_name, email in DUMMY_USERS:
            if db.scalar(select(User).where(User.email == email)):
                print(f"skip     {email} (already exists)")
                continue
            db.add(User(full_name=full_name, email=email, hashed_password=hash_password(DUMMY_PASSWORD), role="traveller"))
            print(f"created  {email}")
        db.commit()
    print(f"\nPassword for all dummy accounts: {DUMMY_PASSWORD}")


if __name__ == "__main__":
    main()

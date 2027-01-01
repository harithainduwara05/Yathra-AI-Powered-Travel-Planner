from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from .. import closing, email_codes, profile_photos
from ..config import get_settings
from ..database import get_db
from ..models import User, UserPreferences
from ..schemas import (
    AccountClosing, AccountCode, EmailCodeOut, NewToken, PasswordChange, PreferencesIn, PreferencesOut, ProfileOut,
    ProfileUpdate, UserOut,
)
from ..security import get_current_user, hash_password, require_traveller, start_session, verify_password

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.get("", response_model=ProfileOut)
def get_profile(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    prefs = db.get(UserPreferences, user.id)
    return ProfileOut(user=UserOut.model_validate(user), preferences=prefs and PreferencesOut.model_validate(prefs),
                      closes_at=closing.closes_at(db, user.id))


@router.patch("", response_model=UserOut)
def update_profile(data: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.full_name = data.full_name.strip()
    db.commit()
    db.refresh(user)
    return user


@router.post("/photo", response_model=UserOut)
def upload_photo(file: UploadFile, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Sets the profile picture (JPG, PNG or WebP, up to 8 MB)."""
    profile_photos.save(db, user, file)
    return user


@router.delete("/photo", response_model=UserOut)
def remove_photo(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    profile_photos.remove(db, user)
    return user


@router.put("/preferences", response_model=PreferencesOut)
def save_preferences(data: PreferencesIn, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Create or replace the user's preferences (used by onboarding and the profile page)."""
    prefs = db.get(UserPreferences, user.id)
    if prefs is None:
        prefs = UserPreferences(user_id=user.id)
        db.add(prefs)
    for field, value in data.model_dump().items():
        setattr(prefs, field, value)
    db.commit()
    db.refresh(prefs)
    return prefs


@router.post("/password", response_model=NewToken)
def change_password(data: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Ends every login of this account. The returned token keeps the person who changed it logged in."""
    if not verify_password(data.current_password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is incorrect")
    user.hashed_password = hash_password(data.new_password)
    db.commit()
    return NewToken(access_token=start_session(db, user))


# ---------- Closing the account (closing.py): a code starts the 10 days, another one stops them ----------

def _check_code(db: Session, user: User, code: str | None, purpose: email_codes.Purpose) -> None:
    if get_settings().smtp_host:
        email_codes.check(db, user.email, code, purpose)
        email_codes.forget(db, user.email)


@router.post("/close/code", response_model=EmailCodeOut)
def send_close_code(request: Request, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Emails the code for what can be done next: close the account, or keep it once that is under way."""
    s = get_settings()
    if not s.smtp_host:
        return EmailCodeOut(required=False)
    purpose = "reopen" if closing.closes_at(db, user.id) else "close"
    email_codes.send(db, user.email, request.client.host if request.client else "", purpose)
    return EmailCodeOut(required=True, resend_seconds=email_codes.RESEND_SECONDS, expires_minutes=s.email_code_minutes)


@router.post("/close", response_model=AccountClosing)
def close_account(data: AccountCode, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    _check_code(db, user, data.code, "close")
    return AccountClosing(closes_at=closing.request(db, user))


@router.post("/keep", response_model=AccountClosing)
def keep_account(data: AccountCode, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    _check_code(db, user, data.code, "reopen")
    if not closing.undo(db, user):
        raise HTTPException(status.HTTP_409_CONFLICT, "This account is not being closed")
    return AccountClosing(closes_at=None)

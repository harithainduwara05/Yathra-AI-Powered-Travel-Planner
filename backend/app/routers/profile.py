from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from .. import closing, email_codes, profile_photos
from ..config import get_settings
from ..database import get_db
from ..models import User, UserPreferences
from ..schemas import (
    AccountClosing, AccountCode, DeleteToken, EmailCodeOut, NewToken, PasswordChange, PreferencesIn, PreferencesOut, ProfileOut,
    ProfileUpdate, UserOut,
)
from ..security import (
    create_step_token, end_sessions, get_current_user, hash_password, require_traveller, start_session, user_for_step,
    verify_password,
)

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.get("", response_model=ProfileOut)
def get_profile(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    prefs = db.get(UserPreferences, user.id)
    return ProfileOut(user=UserOut.model_validate(user), preferences=prefs and PreferencesOut.model_validate(prefs))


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


# ---------- Deleting the account (closing.py): code -> "are you sure?" -> logged out, 10 days to keep it ----------

@router.post("/delete/code", response_model=EmailCodeOut)
def send_delete_code(request: Request, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    s = get_settings()
    if not s.smtp_host:
        return EmailCodeOut(required=False)
    email_codes.send(db, user.email, request.client.host if request.client else "", "close")
    return EmailCodeOut(required=True, resend_seconds=email_codes.RESEND_SECONDS, expires_minutes=s.email_code_minutes)


@router.post("/delete/verify", response_model=DeleteToken)
def verify_delete_code(data: AccountCode, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Swaps the right code for a token that can delete the account. Nothing happens to the account yet."""
    if get_settings().smtp_host:
        email_codes.check(db, user.email, data.code, "close")
        email_codes.forget(db, user.email)
        db.commit()
    return DeleteToken(delete_token=create_step_token(user, "delete-account"))


@router.post("/delete", response_model=AccountClosing)
def delete_account(data: DeleteToken, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Ends every login, also this one. The account goes after 10 days unless its owner logs in and keeps it."""
    owner = user_for_step(db, data.delete_token, "delete-account")
    if owner is None or owner.id != user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That took too long. Please start again.")
    when = closing.request(db, user)
    end_sessions(db, user)
    return AccountClosing(closes_at=when)

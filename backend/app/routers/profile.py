from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User, UserPreferences
from ..schemas import NewToken, PasswordChange, PreferencesIn, PreferencesOut, ProfileOut, ProfileUpdate, UserOut
from ..security import create_access_token, get_current_user, hash_password, require_traveller, verify_password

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
    return NewToken(access_token=create_access_token(user))

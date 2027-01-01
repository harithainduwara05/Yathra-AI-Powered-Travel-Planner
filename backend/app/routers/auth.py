from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import closing, email_codes, limits
from ..config import get_settings
from ..database import get_db
from ..models import EmailProof, User
from ..schemas import (
    EmailCodeIn, EmailCodeOut, KeepIn, KeepOffer, KeepToken, PasswordReset, PasswordResetOut, ResetCodeIn, ResetCodeOut, TokenResponse, UserCreate,
    UserLogin, UserOut,
)
from ..security import (
    create_step_token, get_current_user, hash_password, start_session, user_for_step, verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _not_closed(db: Session, user: User) -> None:
    if closing.is_closed(db, user.id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, closing.CLOSED)


EMAIL_TAKEN = "An account with this email already exists"


@router.post("/email-code", response_model=EmailCodeOut)
def send_email_code(data: EmailCodeIn, request: Request, db: Session = Depends(get_db)):
    """First step of signing up: email a code that /register then asks for."""
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN)
    s = get_settings()
    if not s.smtp_host:
        return EmailCodeOut(required=False)
    email_codes.send(db, email, request.client.host if request.client else "")
    return EmailCodeOut(required=True, resend_seconds=email_codes.RESEND_SECONDS, expires_minutes=s.email_code_minutes)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(data: UserCreate, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN)
    if get_settings().smtp_host:
        email_codes.check(db, email, data.code)

    user = User(full_name=data.full_name.strip(), email=email, hashed_password=hash_password(data.password), role=data.role)
    db.add(user)
    email_codes.forget(db, email)
    try:
        db.flush()
        if get_settings().smtp_host:
            db.add(EmailProof(user_id=user.id))
        db.commit()
    except IntegrityError:  # the same sign-up sent twice at once
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN)
    db.refresh(user)
    return TokenResponse(access_token=start_session(db, user), user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(data: UserLogin, request: Request, db: Session = Depends(get_db)):
    email, ip = data.email.lower(), request.client.host if request.client else ""
    limits.start_login(db, email, ip)
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(data.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    limits.login_succeeded(db, email, ip)
    if data.role is not None and user.role != data.role:
        if data.role == "partner":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "This email belongs to a traveller account. Please join with a separate partner account.",
            )
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "This email belongs to a partner account. Please use Partner Login, or sign up with a separate traveller account.",
        )
    _not_closed(db, user)
    if closing.closes_at(db, user.id):
        offer = _keep_offer(db, user)
        raise HTTPException(status.HTTP_409_CONFLICT, {"message": closing.WAITING, **offer.model_dump(mode="json")})
    return TokenResponse(access_token=start_session(db, user), user=UserOut.model_validate(user))


# ---------- An account that waits to be deleted: log in -> keep it? -> code -> logged in ----------

def _keep_offer(db: Session, user: User) -> KeepOffer:
    return KeepOffer(keep_token=create_step_token(user, "keep-account"), email=user.email, closes_at=closing.closes_at(db, user.id))


def _waiting_user(db: Session, token: str) -> User:
    user = user_for_step(db, token, "keep-account")
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That took too long. Please log in again.")
    _not_closed(db, user)
    if not closing.closes_at(db, user.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This account is not being deleted. Please log in.")
    return user


@router.post("/keep/offer", response_model=KeepOffer)
def keep_offer(data: KeepToken, db: Session = Depends(get_db)):
    """What the page shows after a Google login, which only leaves the token in a cookie."""
    return _keep_offer(db, _waiting_user(db, data.keep_token))


@router.post("/keep/code", response_model=EmailCodeOut)
def send_keep_code(data: KeepToken, request: Request, db: Session = Depends(get_db)):
    user, s = _waiting_user(db, data.keep_token), get_settings()
    if not s.smtp_host:
        return EmailCodeOut(required=False)
    email_codes.send(db, user.email, request.client.host if request.client else "", "reopen")
    return EmailCodeOut(required=True, resend_seconds=email_codes.RESEND_SECONDS, expires_minutes=s.email_code_minutes)


@router.post("/keep", response_model=TokenResponse)
def keep_account(data: KeepIn, db: Session = Depends(get_db)):
    """The account is not deleted after all, and its owner is logged in."""
    user = _waiting_user(db, data.keep_token)
    if get_settings().smtp_host:
        email_codes.check(db, user.email, data.code, "reopen")
        email_codes.forget(db, user.email)
    if not closing.undo(db, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, closing.CLOSED)
    db.refresh(user)
    return TokenResponse(access_token=start_session(db, user), user=UserOut.model_validate(user))


# ---------- Forgot password: email -> code -> new password ----------

@router.post("/forgot-password", response_model=EmailCodeOut)
def forgot_password(data: EmailCodeIn, request: Request, db: Session = Depends(get_db)):
    """Email a code to the owner of an account."""
    email, s = data.email.lower(), get_settings()
    if not s.smtp_host:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Password reset is not available right now.")
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no YATHRA account with this email. Check it, or sign up.")
    _not_closed(db, user)
    email_codes.send(db, email, request.client.host if request.client else "", "reset")
    return EmailCodeOut(required=True, resend_seconds=email_codes.RESEND_SECONDS, expires_minutes=s.email_code_minutes)


@router.post("/forgot-password/verify", response_model=ResetCodeOut)
def verify_reset_code(data: ResetCodeIn, db: Session = Depends(get_db)):
    """Swap the right code for a token that can set one new password."""
    email = data.email.lower()
    email_codes.check(db, email, data.code, "reset")
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no YATHRA account with this email.")
    email_codes.forget(db, email)
    db.commit()
    return ResetCodeOut(reset_token=create_step_token(user, "password-reset"))


@router.post("/forgot-password/reset", response_model=PasswordResetOut)
def reset_password(data: PasswordReset, db: Session = Depends(get_db)):
    """Set the new password. Every login made with the old one ends."""
    user = user_for_step(db, data.reset_token, "password-reset")
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This password reset has expired. Please start again.")
    _not_closed(db, user)
    user.hashed_password = hash_password(data.new_password)
    limits.forget_logins(db, user.email)
    if db.get(EmailProof, user.id) is None:
        db.add(EmailProof(user_id=user.id))
    db.commit()
    return PasswordResetOut(role=user.role)


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return current_user

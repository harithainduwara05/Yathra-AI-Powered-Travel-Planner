"""The bell on the traveller's dashboard."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from .. import booking_news
from ..database import get_db
from ..models import Notification, PartnerBooking, User
from ..schemas import NotificationsOut
from ..security import require_traveller

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=NotificationsOut)
def my_notifications(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """The newest 20, and how many are unread."""
    booking_news.close_unanswered(db, PartnerBooking.traveller_id == user.id)
    mine = Notification.user_id == user.id
    return {
        "items": db.scalars(select(Notification).where(mine).order_by(Notification.id.desc()).limit(20)).all(),
        "unread": db.scalar(select(func.count(Notification.id)).where(mine, Notification.read.is_(False))),
    }


@router.post("/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_read(up_to: int, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Everything up to this id was seen. Newer ones that arrived meanwhile stay unread."""
    db.execute(update(Notification).where(Notification.user_id == user.id, Notification.id <= up_to).values(read=True)
               .execution_options(synchronize_session=False))
    db.commit()

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import ai_pool, assistant, limits
from ..database import get_db
from ..models import User
from ..security import require_traveller

router = APIRouter(prefix="/api/chat", tags=["assistant"])


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    # The conversation so far, exactly as the last reply returned it
    history: list[dict[str, Any]] = Field(default_factory=list, max_length=200)
    voice: bool = False


@router.post("")
async def chat(data: ChatIn, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """One turn with YATHRA AI. Returns the reply, the updated history and any actions (trip saved).

    429 when the user has no messages left today. When many people ask at once, it waits for its turn."""
    return await ai_pool.run(db, lambda: answer(data, user, db))


def answer(data: ChatIn, user: User, db: Session) -> dict:
    user_id = user.id
    day = limits.use_chat_message(db, user_id)
    try:
        result = assistant.chat(user, db, data.history, data.message.strip(), data.voice)
    except Exception as exc:
        limits.return_chat_message(db, user_id, day)
        if isinstance(exc, assistant.AssistantUnavailable):
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc
        raise
    return {**result, "usage": limits.chat_usage(db, user_id)}


@router.get("/usage")
def usage(user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """Messages left today; both null when there is no limit."""
    return limits.chat_usage(db, user.id)

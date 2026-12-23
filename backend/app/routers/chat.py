from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import assistant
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
def chat(data: ChatIn, user: User = Depends(require_traveller), db: Session = Depends(get_db)):
    """One turn with YATHRA AI. Returns the reply, the updated history and any actions (trip saved)."""
    try:
        return assistant.chat(user, db, data.history, data.message.strip(), data.voice)
    except assistant.AssistantUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.services.assistant import ChatInput, ChatOutput, chat
from app.services.auth import require_session

router = APIRouter(prefix="/assistant", tags=["Assistant"])
Database = Annotated[Session, Depends(get_db)]


@router.get("/status")
def status(request: Request, db: Database):
    require_session(request, db)
    provider, model = get_settings().ai_provider
    return {"generation_available": provider is not None, "provider": provider or "gemini", "model": model}


@router.post("/chat", response_model=ChatOutput)
def assistant_chat(data: ChatInput, request: Request, db: Database):
    return chat(db, require_session(request, db), data)

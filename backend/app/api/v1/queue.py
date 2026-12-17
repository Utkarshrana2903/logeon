from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user, require_role
from app.core.redis import get_redis
from app.models.entities import Event, User
from app.models.enums import UserRole
from app.schemas.queue import QueueAdmitResponse, QueueJoinResponse, QueueStatusResponse
from app.services.queue_service import (
    admit_next_batch,
    get_waiting_room_status,
    join_waiting_room,
)

router = APIRouter(tags=["Virtual Waiting Room"])


@router.post("/events/{event_id}/queue/join", response_model=QueueJoinResponse)
async def join_queue(
    event_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QueueJoinResponse:
    event = (await db.execute(select(Event).where(Event.id == event_id))).scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")

    result = await join_waiting_room(get_redis(), event_id=event_id, user_id=current_user.id)
    return QueueJoinResponse(**result)


@router.get("/events/{event_id}/queue/status", response_model=QueueStatusResponse)
async def queue_status(
    event_id: UUID,
    current_user: User = Depends(get_current_user),
) -> QueueStatusResponse:
    result = await get_waiting_room_status(get_redis(), event_id=event_id, user_id=current_user.id)
    return QueueStatusResponse(**result)


@router.post("/organizer/events/{event_id}/queue/admit", response_model=QueueAdmitResponse)
async def organizer_admit_batch(
    event_id: UUID,
    batch_size: int = Query(default=25, ge=1, le=500),
    _organizer: User = Depends(require_role(UserRole.ORGANIZER, UserRole.ADMIN)),
) -> QueueAdmitResponse:
    admitted_count, remaining = await admit_next_batch(
        get_redis(), event_id=event_id, batch_size=batch_size
    )
    return QueueAdmitResponse(
        event_id=event_id,
        admitted_count=admitted_count,
        remaining_in_queue=remaining,
    )
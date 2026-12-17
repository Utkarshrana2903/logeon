import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.redis import get_redis
from app.models.entities import Event, EventSeat, Seat
from app.models.enums import EventSeatStatus, EventStatus
from app.schemas.events import EventResponse, EventSeatMapResponse, LiveSeatItem

router = APIRouter(prefix="/events", tags=["Events & Seat Map"])

EVENT_CACHE_TTL_SECONDS = 300


@router.get("", response_model=list[EventResponse])
async def list_events(db: AsyncSession = Depends(get_db)) -> list[Event]:
    stmt = (
        select(Event)
        .options(selectinload(Event.venue))
        .where(Event.status != EventStatus.DRAFT)
        .order_by(Event.starts_at.asc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/{event_id}", response_model=EventResponse)
async def get_event(event_id: UUID, db: AsyncSession = Depends(get_db)) -> EventResponse:
    redis = get_redis()
    cache_key = f"cache:event:{event_id}"

    cached = await redis.get(cache_key)
    if cached is not None:
        return EventResponse.model_validate_json(cached)

    stmt = select(Event).options(selectinload(Event.venue)).where(Event.id == event_id)
    result = await db.execute(stmt)
    event = result.scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")

    response = EventResponse.model_validate(event)
    await redis.set(cache_key, response.model_dump_json(), ex=EVENT_CACHE_TTL_SECONDS)
    return response


@router.get("/{event_id}/seats", response_model=EventSeatMapResponse)
async def get_event_seats(
    event_id: UUID, db: AsyncSession = Depends(get_db)
) -> EventSeatMapResponse:
    event_res = await db.execute(select(Event).where(Event.id == event_id))
    event = event_res.scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")

    stmt = (
        select(EventSeat)
        .join(Seat, EventSeat.seat_id == Seat.id)
        .options(selectinload(EventSeat.seat))
        .where(EventSeat.event_id == event_id)
        .order_by(Seat.row_label.asc(), Seat.seat_number.asc())
    )
    event_seats = list((await db.execute(stmt)).scalars().all())

    # Single batched Redis MGET for all hold keys
    redis = get_redis()
    hold_keys = [f"hold:{event_id}:{es.id}" for es in event_seats]
    hold_values = await redis.mget(hold_keys) if hold_keys else []

    live_seats: list[LiveSeatItem] = []
    available_count = 0
    held_count = 0
    booked_count = 0

    for es, hold_val in zip(event_seats, hold_values, strict=True):
        if es.status == EventSeatStatus.BOOKED:
            live_status = "BOOKED"
            booked_count += 1
        elif hold_val is not None:
            live_status = "HELD"
            held_count += 1
        else:
            live_status = "AVAILABLE"
            available_count += 1

        live_seats.append(
            LiveSeatItem(
                event_seat_id=es.id,
                seat_id=es.seat_id,
                section=es.seat.section,
                row_label=es.seat.row_label,
                seat_number=es.seat.seat_number,
                tier=es.seat.tier,
                x_coord=es.seat.x_coord,
                y_coord=es.seat.y_coord,
                price_minor=es.price_minor,
                status=live_status,
            )
        )

    return EventSeatMapResponse(
        event_id=event.id,
        currency=event.currency,
        total_seats=len(live_seats),
        available_count=available_count,
        held_count=held_count,
        booked_count=booked_count,
        seats=live_seats,
    )
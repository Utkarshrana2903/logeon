from collections import defaultdict
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import require_role
from app.core.redis import get_redis
from app.models.entities import BookingItem, Event, EventSeat, Ticket, User
from app.models.enums import EventSeatStatus, UserRole
from app.schemas.tickets import OrganizerEventMetricsResponse, TierMetric
from app.services.queue_service import queue_key

router = APIRouter(prefix="/organizer", tags=["Organizer Analytics"])


@router.get("/events/{event_id}/metrics", response_model=OrganizerEventMetricsResponse)
async def get_event_metrics(
    event_id: UUID,
    _organizer: User = Depends(require_role(UserRole.ORGANIZER, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> OrganizerEventMetricsResponse:
    event = (await db.execute(select(Event).where(Event.id == event_id))).scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")

    event_seats = list(
        (
            await db.execute(
                select(EventSeat)
                .options(selectinload(EventSeat.seat))
                .where(EventSeat.event_id == event_id)
            )
        )
        .scalars()
        .all()
    )

    redis = get_redis()
    hold_keys = [f"hold:{event_id}:{es.id}" for es in event_seats]
    hold_vals = await redis.mget(hold_keys) if hold_keys else []
    queue_depth = int(await redis.zcard(queue_key(event_id)))

    checked_in_stmt = (
        select(func.count(Ticket.id))
        .join(BookingItem, Ticket.booking_item_id == BookingItem.id)
        .join(EventSeat, BookingItem.event_seat_id == EventSeat.id)
        .where(EventSeat.event_id == event_id, Ticket.checked_in_at.is_not(None))
    )
    checked_in_count = int((await db.execute(checked_in_stmt)).scalar_one() or 0)

    tier_buckets: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "booked": 0, "held": 0, "available": 0, "revenue_minor": 0}
    )

    total_booked = 0
    total_held = 0
    total_available = 0
    gross_revenue = 0

    for es, hold_val in zip(event_seats, hold_vals, strict=True):
        bucket = tier_buckets[es.seat.tier.value]
        bucket["total"] += 1

        if es.status == EventSeatStatus.BOOKED:
            bucket["booked"] += 1
            bucket["revenue_minor"] += es.price_minor
            total_booked += 1
            gross_revenue += es.price_minor
        elif hold_val is not None:
            bucket["held"] += 1
            total_held += 1
        else:
            bucket["available"] += 1
            total_available += 1

    return OrganizerEventMetricsResponse(
        event_id=event.id,
        title=event.title,
        currency=event.currency,
        total_seats=len(event_seats),
        booked_seats=total_booked,
        held_seats=total_held,
        available_seats=total_available,
        checked_in_tickets=checked_in_count,
        gross_revenue_minor=gross_revenue,
        active_queue_depth=queue_depth,
        tiers=[TierMetric(tier=tier, **counts) for tier, counts in sorted(tier_buckets.items())],
    )
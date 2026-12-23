from collections import defaultdict
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import require_role
from app.core.redis import get_redis
from app.models.entities import BookingItem, Event, EventSeat, Ticket, User
from app.models.enums import EventSeatStatus, UserRole
from app.schemas.tickets import OrganizerEventMetricsResponse, TierMetric
from app.services.catalog_sync import sync_live_catalog
from app.services.queue_service import queue_key

router = APIRouter(prefix="/organizer", tags=["Organizer Analytics"])


@router.get("/overview")
async def get_multiplex_overview(
    _organizer: User = Depends(require_role(UserRole.ORGANIZER, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Aggregate live revenue, occupancy, holds, and check-ins across all halls and screenings."""
    events = list(
        (
            await db.execute(
                select(Event)
                .options(selectinload(Event.venue))
                .order_by(Event.starts_at.asc())
            )
        )
        .scalars()
        .all()
    )

    if not events:
        return {
            "currency": "INR",
            "total_revenue_minor": 0,
            "total_booked": 0,
            "total_held": 0,
            "total_seats": 0,
            "total_checked_in": 0,
            "total_events": 0,
            "halls": [],
            "screenings": [],
        }

    # 1. Aggregate seat capacity, booked counts, and gross revenue per event in a single SQL query
    seat_agg_stmt = select(
        EventSeat.event_id,
        func.count(EventSeat.id).label("total_seats"),
        func.sum(
            case((EventSeat.status == EventSeatStatus.BOOKED, 1), else_=0)
        ).label("booked_seats"),
        func.sum(
            case(
                (EventSeat.status == EventSeatStatus.BOOKED, EventSeat.price_minor),
                else_=0,
            )
        ).label("revenue_minor"),
    ).group_by(EventSeat.event_id)

    seat_stats: dict[UUID, dict[str, int]] = {}
    for row in (await db.execute(seat_agg_stmt)).all():
        seat_stats[row.event_id] = {
            "total_seats": int(row.total_seats or 0),
            "booked_seats": int(row.booked_seats or 0),
            "revenue_minor": int(row.revenue_minor or 0),
        }

    # 2. Aggregate checked-in tickets per event
    checkin_stmt = (
        select(EventSeat.event_id, func.count(Ticket.id).label("checked_in"))
        .join(BookingItem, Ticket.booking_item_id == BookingItem.id)
        .join(EventSeat, BookingItem.event_seat_id == EventSeat.id)
        .where(Ticket.checked_in_at.is_not(None))
        .group_by(EventSeat.event_id)
    )
    checkin_stats: dict[UUID, int] = {
        row.event_id: int(row.checked_in or 0)
        for row in (await db.execute(checkin_stmt)).all()
    }

    # 3. Count live Redis seat holds per event from active hold:* keys
    redis = get_redis()
    holds_by_event: dict[str, int] = defaultdict(int)
    async for key in redis.scan_iter("hold:*"):
        parts = key.split(":")
        if len(parts) >= 3:
            holds_by_event[parts[1]] += 1

    hall_buckets: dict[str, dict[str, Any]] = {}
    screenings: list[dict[str, Any]] = []

    total_revenue_minor = 0
    total_booked = 0
    total_held = 0
    total_seats = 0
    total_checked_in = 0

    for ev in events:
        st = seat_stats.get(
            ev.id,
            {
                "total_seats": ev.venue.total_capacity,
                "booked_seats": 0,
                "revenue_minor": 0,
            },
        )
        ev_total = st["total_seats"]
        ev_booked = st["booked_seats"]
        ev_revenue = st["revenue_minor"]
        ev_held = holds_by_event.get(str(ev.id), 0)
        ev_checked_in = checkin_stats.get(ev.id, 0)
        ev_available = max(0, ev_total - ev_booked - ev_held)

        total_revenue_minor += ev_revenue
        total_booked += ev_booked
        total_held += ev_held
        total_seats += ev_total
        total_checked_in += ev_checked_in

        venue_key = str(ev.venue.id)
        if venue_key not in hall_buckets:
            hall_buckets[venue_key] = {
                "venue_id": venue_key,
                "venue_name": ev.venue.name,
                "city": ev.venue.city,
                "venue_type": ev.venue.venue_type,
                "capacity": ev.venue.total_capacity,
                "currency": ev.currency,
                "event_count": 0,
                "total_seats": 0,
                "booked_seats": 0,
                "held_seats": 0,
                "checked_in_tickets": 0,
                "revenue_minor": 0,
            }

        hb = hall_buckets[venue_key]
        hb["event_count"] += 1
        hb["total_seats"] += ev_total
        hb["booked_seats"] += ev_booked
        hb["held_seats"] += ev_held
        hb["checked_in_tickets"] += ev_checked_in
        hb["revenue_minor"] += ev_revenue

        screenings.append(
            {
                "id": str(ev.id),
                "title": ev.title,
                "category": ev.category,
                "currency": ev.currency,
                "starts_at": ev.starts_at.isoformat(),
                "format_label": ev.format_label,
                "queue_enabled": ev.queue_enabled,
                "poster_url": ev.poster_url,
                "backdrop_url": ev.backdrop_url,
                "venue_id": venue_key,
                "venue_name": ev.venue.name,
                "city": ev.venue.city,
                "venue_type": ev.venue.venue_type,
                "total_seats": ev_total,
                "booked_seats": ev_booked,
                "held_seats": ev_held,
                "available_seats": ev_available,
                "checked_in_tickets": ev_checked_in,
                "revenue_minor": ev_revenue,
            }
        )

    halls = list(hall_buckets.values())
    for hb in halls:
        hb["occupancy_pct"] = round(
            (hb["booked_seats"] / max(hb["total_seats"], 1)) * 100, 1
        )
    halls.sort(key=lambda h: (-h["revenue_minor"], h["venue_name"]))

    return {
        "currency": "INR",
        "total_revenue_minor": total_revenue_minor,
        "total_booked": total_booked,
        "total_held": total_held,
        "total_seats": total_seats,
        "total_checked_in": total_checked_in,
        "total_events": len(events),
        "halls": halls,
        "screenings": screenings,
    }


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


@router.post("/catalog/sync")
async def trigger_catalog_sync(
    db: AsyncSession = Depends(get_db),
    _organizer: User = Depends(require_role(UserRole.ORGANIZER, UserRole.ADMIN)),
) -> dict[str, object]:
    result = await sync_live_catalog(db)
    redis = get_redis()
    async for key in redis.scan_iter("cache:event*"):
        await redis.delete(key)
    return result
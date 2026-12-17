import json
import uuid
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.redis import (
    get_acquire_seats_script,
    get_redis,
    get_release_seats_script,
)
from app.models.entities import Booking, BookingItem, Event, EventSeat
from app.models.enums import BookingStatus, EventSeatStatus
from app.workers.tasks import generate_tickets_for_booking


def _hold_key(event_id: UUID, event_seat_id: UUID) -> str:
    return f"hold:{event_id}:{event_seat_id}"


def _owner_token(user_id: UUID, booking_id: UUID) -> str:
    return f"{user_id}:{booking_id}"


async def _publish_seat_delta(
    event_id: UUID, seat_ids: list[str], new_status: str
) -> None:
    redis = get_redis()
    payload = json.dumps({"event_id": str(event_id), "seat_ids": seat_ids, "status": new_status})
    await redis.publish(f"channel:event:{event_id}:seats", payload)


async def acquire_seat_hold(
    db: AsyncSession,
    user_id: UUID,
    event_id: UUID,
    event_seat_ids: list[UUID],
    idempotency_key: str,
) -> Booking:
    # 1. Idempotency check: return existing booking if key was already processed
    existing_res = await db.execute(
        select(Booking).where(Booking.idempotency_key == idempotency_key)
    )
    existing_booking = existing_res.scalar_one_or_none()
    if existing_booking is not None:
        if existing_booking.user_id != user_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Idempotency key already used by another user",
            )
        return existing_booking

    # 2. Deduplicate and deterministically sort seat IDs
    sorted_seat_ids = sorted(set(event_seat_ids))

    # 3. Validate event exists
    event_res = await db.execute(select(Event).where(Event.id == event_id))
    event = event_res.scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")

    # 4. Validate all requested seats belong to this event and are not permanently BOOKED
    seats_res = await db.execute(
        select(EventSeat).where(
            EventSeat.event_id == event_id,
            EventSeat.id.in_(sorted_seat_ids),
        )
    )
    event_seats = list(seats_res.scalars().all())
    if len(event_seats) != len(sorted_seat_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more requested seats do not exist for this event",
        )

    for es in event_seats:
        if es.status == EventSeatStatus.BOOKED:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Seat {es.id} is already sold",
            )

    # 5. PHASE 1: Atomic Redis Lua multi-seat hold
    booking_id = uuid.uuid4()
    keys = [_hold_key(event_id, sid) for sid in sorted_seat_ids]
    owner = _owner_token(user_id, booking_id)

    acquire_script = get_acquire_seats_script()
    result = await acquire_script(
        keys=keys,
        args=[owner, str(settings.seat_hold_ttl_seconds)],
    )
    if int(result[0]) != 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Seat conflict: {result[1]} is currently held by another user",
        )

    # 6. Persist PENDING booking in PostgreSQL (rollback Redis hold if DB write fails)
    total_minor = sum(es.price_minor for es in event_seats)
    expires_at = datetime.now(UTC) + timedelta(seconds=settings.seat_hold_ttl_seconds)
    seat_id_strings = [str(sid) for sid in sorted_seat_ids]

    booking = Booking(
        id=booking_id,
        user_id=user_id,
        event_id=event_id,
        status=BookingStatus.PENDING,
        total_amount_minor=total_minor,
        currency=event.currency,
        held_seat_ids=seat_id_strings,
        idempotency_key=idempotency_key,
        expires_at=expires_at,
    )
    db.add(booking)
    try:
        await db.commit()
        await db.refresh(booking)
    except Exception:
        await db.rollback()
        release_script = get_release_seats_script()
        await release_script(keys=keys, args=[owner])
        raise

    await _publish_seat_delta(event_id, seat_id_strings, "HELD")
    return booking


async def release_seat_hold(
    db: AsyncSession,
    user_id: UUID,
    booking_id: UUID,
) -> Booking:
    res = await db.execute(select(Booking).where(Booking.id == booking_id).with_for_update())
    booking = res.scalar_one_or_none()
    if booking is None or booking.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    if booking.status != BookingStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot release booking in status {booking.status.value}",
        )

    keys = [_hold_key(booking.event_id, UUID(sid)) for sid in booking.held_seat_ids]
    owner = _owner_token(booking.user_id, booking.id)

    release_script = get_release_seats_script()
    await release_script(keys=keys, args=[owner])

    booking.status = BookingStatus.CANCELLED
    await db.commit()
    await db.refresh(booking)

    await _publish_seat_delta(booking.event_id, booking.held_seat_ids, "AVAILABLE")
    return booking


async def finalize_booking_on_payment(
    db: AsyncSession,
    booking_id: UUID,
    payment_provider_ref: str,
    event_type: str,
) -> Booking:
    # 1. Lock the Booking row first
    res = await db.execute(select(Booking).where(Booking.id == booking_id).with_for_update())
    booking = res.scalar_one_or_none()
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    # 2. Idempotent replay: if already CONFIRMED, return cleanly
    if booking.status == BookingStatus.CONFIRMED:
        return booking

    if booking.status != BookingStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Booking is no longer PENDING (current status: {booking.status.value})",
        )

    seat_uuids = sorted(UUID(sid) for sid in booking.held_seat_ids)
    keys = [_hold_key(booking.event_id, sid) for sid in seat_uuids]
    owner = _owner_token(booking.user_id, booking.id)

    # Handle failed payment event cleanly
    if event_type != "payment.succeeded":
        booking.status = BookingStatus.CANCELLED
        booking.payment_provider_ref = payment_provider_ref
        await db.commit()
        release_script = get_release_seats_script()
        await release_script(keys=keys, args=[owner])
        await _publish_seat_delta(booking.event_id, booking.held_seat_ids, "AVAILABLE")
        return booking

    # 3. PHASE 2: Pessimistic PostgreSQL row locks sorted by ID (deadlock-free)
    seats_stmt = (
        select(EventSeat)
        .where(EventSeat.event_id == booking.event_id, EventSeat.id.in_(seat_uuids))
        .order_by(EventSeat.id.asc())
        .with_for_update()
    )
    locked_seats = list((await db.execute(seats_stmt)).scalars().all())

    if len(locked_seats) != len(seat_uuids) or any(
        es.status != EventSeatStatus.AVAILABLE for es in locked_seats
    ):
        booking.status = BookingStatus.EXPIRED
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="One or more seats were already booked before payment finalized",
        )

    # 4. Flip seats to BOOKED and insert BookingItems (guarded by UNIQUE(event_seat_id))
    for es in locked_seats:
        es.status = EventSeatStatus.BOOKED
        es.version += 1
        db.add(
            BookingItem(
                booking_id=booking.id,
                event_seat_id=es.id,
                price_minor=es.price_minor,
            )
        )

    booking.status = BookingStatus.CONFIRMED
    booking.payment_provider_ref = payment_provider_ref

    try:
        await db.commit()
        await db.refresh(booking)
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Database uniqueness guard blocked a duplicate seat booking",
        ) from exc

    # 5. Clean up temporary Redis hold keys & broadcast permanent BOOKED status
    release_script = get_release_seats_script()
    await release_script(keys=keys, args=[owner])
    await _publish_seat_delta(booking.event_id, booking.held_seat_ids, "BOOKED")

    # 6. Offload HMAC QR signing, PDF rendering, and email dispatch to RabbitMQ + Celery
    generate_tickets_for_booking.delay(str(booking.id))

    return booking
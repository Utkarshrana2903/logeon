from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.entities import Booking, Event, User, Venue
from app.models.enums import BookingStatus
from app.schemas.bookings import (
    BookingResponse,
    CheckoutResponse,
    HoldSeatsRequest,
    PaymentWebhookPayload,
)
from app.services.booking_service import (
    acquire_seat_hold,
    finalize_booking_on_payment,
    release_seat_hold,
)
from app.services.payment_adapter import PaymentProvider, get_payment_provider

router = APIRouter(tags=["Bookings & Payments"])


@router.get("/bookings/me")
async def list_my_bookings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[dict[str, object]]:
    stmt = (
        select(Booking, Event, Venue)
        .join(Event, Booking.event_id == Event.id)
        .join(Venue, Event.venue_id == Venue.id)
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.created_at.desc())
        .limit(30)
    )
    rows = (await db.execute(stmt)).all()
    return [
        {
            "booking_id": str(b.id),
            "event_id": str(b.event_id),
            "event_title": ev.title,
            "category": ev.category,
            "poster_url": ev.poster_url,
            "format_label": ev.format_label,
            "venue_name": venue.name,
            "city": venue.city,
            "starts_at": ev.starts_at.isoformat(),
            "status": b.status.value,
            "seat_count": len(b.held_seat_ids or []),
            "total_amount_minor": b.total_amount_minor,
            "currency": b.currency,
            "created_at": b.created_at.isoformat(),
        }
        for b, ev, venue in rows
    ]


@router.post(
    "/events/{event_id}/holds",
    response_model=BookingResponse,
    status_code=status.HTTP_201_CREATED,
)
async def hold_seats(
    event_id: UUID,
    payload: HoldSeatsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Booking:
    return await acquire_seat_hold(
        db=db,
        user_id=current_user.id,
        event_id=event_id,
        event_seat_ids=payload.event_seat_ids,
        idempotency_key=payload.idempotency_key,
    )


@router.delete("/holds/{booking_id}", response_model=BookingResponse)
async def cancel_hold(
    booking_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Booking:
    return await release_seat_hold(db=db, user_id=current_user.id, booking_id=booking_id)


@router.get("/bookings/{booking_id}", response_model=BookingResponse)
async def get_booking(
    booking_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Booking:
    res = await db.execute(select(Booking).where(Booking.id == booking_id))
    booking = res.scalar_one_or_none()
    if booking is None or booking.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    return booking


@router.post("/bookings/{booking_id}/checkout", response_model=CheckoutResponse)
async def initiate_checkout(
    booking_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
) -> CheckoutResponse:
    res = await db.execute(select(Booking).where(Booking.id == booking_id))
    booking = res.scalar_one_or_none()
    if booking is None or booking.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    if booking.status != BookingStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Booking cannot be checked out in status {booking.status.value}",
        )

    session = await payment_provider.create_checkout(
        booking_id=booking.id,
        amount_minor=booking.total_amount_minor,
        currency=booking.currency,
        idempotency_key=booking.idempotency_key,
    )

    booking.payment_provider_ref = session.payment_provider_ref
    await db.commit()

    return CheckoutResponse(
        booking_id=booking.id,
        payment_provider_ref=session.payment_provider_ref,
        checkout_url=session.checkout_url,
        amount_minor=booking.total_amount_minor,
        currency=booking.currency,
        expires_at=booking.expires_at,
        dev_webhook_payload=session.dev_webhook_payload,
        dev_webhook_signature=session.dev_webhook_signature,
    )


@router.post("/webhooks/payments", response_model=BookingResponse)
async def payment_webhook(
    request: Request,
    x_logeon_signature: str = Header(..., alias="X-Logeon-Signature"),
    db: AsyncSession = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
) -> Booking:
    raw_body = await request.body()
    if not payment_provider.verify_webhook_signature(raw_body, x_logeon_signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook HMAC signature",
        )

    payload = PaymentWebhookPayload.model_validate_json(raw_body)
    return await finalize_booking_on_payment(
        db=db,
        booking_id=payload.booking_id,
        payment_provider_ref=payload.payment_provider_ref,
        event_type=payload.event_type,
    )
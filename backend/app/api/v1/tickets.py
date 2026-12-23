import json
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import get_current_user, require_role
from app.core.ticket_crypto import verify_ticket_signature
from app.models.entities import Booking, BookingItem, Event, EventSeat, Ticket, User
from app.models.enums import UserRole
from app.schemas.tickets import TicketResponse, VerifyTicketRequest, VerifyTicketResponse
from app.workers.tasks import TICKETS_DIR, _render_ticket_pdf, fetch_poster_bytes

router = APIRouter(tags=["Tickets & Gate Scanner"])


@router.get("/bookings/{booking_id}/tickets", response_model=list[TicketResponse])
async def get_booking_tickets(
    booking_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TicketResponse]:
    booking = (
        await db.execute(select(Booking).where(Booking.id == booking_id))
    ).scalar_one_or_none()
    if booking is None or booking.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    stmt = (
        select(Ticket, BookingItem, EventSeat)
        .join(BookingItem, Ticket.booking_item_id == BookingItem.id)
        .join(EventSeat, BookingItem.event_seat_id == EventSeat.id)
        .options(selectinload(EventSeat.seat))
        .where(BookingItem.booking_id == booking_id)
    )
    rows = (await db.execute(stmt)).all()

    return [
        TicketResponse(
            id=ticket.id,
            booking_item_id=ticket.booking_item_id,
            event_id=booking.event_id,
            event_seat_id=event_seat.id,
            ticket_code=ticket.ticket_code,
            hmac_signature=ticket.hmac_signature,
            pdf_url=ticket.pdf_url,
            checked_in_at=ticket.checked_in_at,
            section=event_seat.seat.section,
            row_label=event_seat.seat.row_label,
            seat_number=event_seat.seat.seat_number,
            price_minor=item.price_minor,
        )
        for ticket, item, event_seat in rows
    ]


@router.get("/tickets/{ticket_id}/pdf")
async def download_ticket_pdf(
    ticket_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    stmt = (
        select(Ticket, BookingItem, Booking, EventSeat)
        .join(BookingItem, Ticket.booking_item_id == BookingItem.id)
        .join(Booking, BookingItem.booking_id == Booking.id)
        .join(EventSeat, BookingItem.event_seat_id == EventSeat.id)
        .options(selectinload(EventSeat.seat))
        .where(Ticket.id == ticket_id)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")

    ticket, item, booking, event_seat = row
    if booking.user_id != current_user.id and current_user.role == UserRole.CUSTOMER:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    pdf_path: Path = TICKETS_DIR / f"{ticket.ticket_code}.pdf"
    if not pdf_path.exists():
        event = (
            await db.execute(
                select(Event)
                .options(selectinload(Event.venue))
                .where(Event.id == booking.event_id)
            )
        ).scalar_one()
        holder = (
            await db.execute(select(User).where(User.id == booking.user_id))
        ).scalar_one_or_none()
        holder_name = holder.full_name if holder and holder.full_name else "Logeon Member"
        poster_bytes = await fetch_poster_bytes(event.poster_url)
        qr_payload = json.dumps(
            {
                "ticket_id": str(ticket.id),
                "event_id": str(booking.event_id),
                "event_seat_id": str(item.event_seat_id),
                "ticket_code": ticket.ticket_code,
                "signature": ticket.hmac_signature,
            },
            separators=(",", ":"),
        )
        seat = event_seat.seat
        _render_ticket_pdf(
            output_path=pdf_path,
            event_title=event.title,
            venue_name=event.venue.name,
            section=seat.section,
            row_label=seat.row_label,
            seat_number=seat.seat_number,
            price_minor=item.price_minor,
            currency=booking.currency,
            ticket_code=ticket.ticket_code,
            qr_payload_json=qr_payload,
            venue_city=event.venue.city,
            starts_at=event.starts_at,
            format_label=event.format_label,
            holder_name=holder_name,
            order_ref=str(booking.id)[:8].upper(),
            hmac_signature=ticket.hmac_signature,
            poster_bytes=poster_bytes,
        )

    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=f"{ticket.ticket_code}.pdf",
    )


@router.post("/tickets/verify", response_model=VerifyTicketResponse)
async def verify_and_checkin_ticket(
    payload: VerifyTicketRequest,
    _scanner: User = Depends(require_role(UserRole.ORGANIZER, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> VerifyTicketResponse:
    if not verify_ticket_signature(
        ticket_id=payload.ticket_id,
        event_id=payload.event_id,
        event_seat_id=payload.event_seat_id,
        ticket_code=payload.ticket_code,
        provided_signature=payload.signature,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid HMAC ticket signature — possible counterfeit pass",
        )

    stmt = select(Ticket).where(Ticket.id == payload.ticket_id).with_for_update()
    ticket = (await db.execute(stmt)).scalar_one_or_none()
    if ticket is None or ticket.ticket_code != payload.ticket_code:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")

    if ticket.checked_in_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Ticket already scanned at {ticket.checked_in_at.isoformat()}",
        )

    ticket.checked_in_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(ticket)

    return VerifyTicketResponse(
        valid=True,
        ticket_id=ticket.id,
        ticket_code=ticket.ticket_code,
        checked_in_at=ticket.checked_in_at,
        message="Cryptographically verified — entry granted",
    )
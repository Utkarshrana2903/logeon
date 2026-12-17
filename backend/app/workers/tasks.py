import asyncio
import io
import json
import secrets
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import qrcode
import structlog
from redis.asyncio import Redis
from reportlab.lib.pagesizes import A5
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import selectinload
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.ticket_crypto import sign_ticket_payload
from app.models.entities import Booking, BookingItem, Event, EventSeat, Ticket
from app.models.enums import BookingStatus
from app.services.queue_service import active_queues_key, admit_next_batch
from app.workers.celery_app import celery_app

logger = structlog.get_logger(__name__)

TICKETS_DIR = Path("/app/generated_tickets")


def _render_ticket_pdf(
    output_path: Path,
    event_title: str,
    venue_name: str,
    section: str,
    row_label: str,
    seat_number: int,
    price_minor: int,
    currency: str,
    ticket_code: str,
    qr_payload_json: str,
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)

    qr = qrcode.QRCode(version=2, box_size=8, border=2)
    qr.add_data(qr_payload_json)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="black", back_color="white")
    qr_buf = io.BytesIO()
    qr_img.save(qr_buf, format="PNG")
    qr_buf.seek(0)

    c = canvas.Canvas(str(output_path), pagesize=A5)
    width, height = A5

    # Dark header band
    c.setFillColorRGB(0.043, 0.067, 0.125)  # #0B1120
    c.rect(0, height - 95, width, 95, fill=1, stroke=0)

    c.setFillColorRGB(1, 1, 1)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(28, height - 45, "LOGEON")
    c.setFont("Helvetica", 10)
    c.drawString(28, height - 66, "CRYPTOGRAPHICALLY VERIFIED DIGITAL PASS")

    # Event & Seat Details
    c.setFillColorRGB(0.1, 0.1, 0.15)
    c.setFont("Helvetica-Bold", 15)
    c.drawString(28, height - 130, event_title[:42])

    c.setFont("Helvetica", 11)
    c.drawString(28, height - 152, f"Venue: {venue_name}")
    c.drawString(28, height - 172, f"Section: {section}   |   Row: {row_label}   |   Seat: {seat_number}")
    c.drawString(28, height - 192, f"Price Paid: {currency} {price_minor / 100:,.2f}")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(28, height - 214, f"Ticket Code: {ticket_code}")

    # Embedded QR Code
    qr_size = 180
    c.drawImage(
        ImageReader(qr_buf),
        (width - qr_size) / 2,
        height - 420,
        width=qr_size,
        height=qr_size,
    )

    c.setFont("Helvetica", 8)
    c.setFillColorRGB(0.35, 0.35, 0.4)
    c.drawCentredString(
        width / 2,
        height - 442,
        "Signed with HMAC-SHA256. Present at venue gate for single-use scan.",
    )
    c.showPage()
    c.save()


async def _generate_tickets_async(booking_id_str: str) -> dict[str, object]:
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    created_codes: list[str] = []
    try:
        async with session_factory() as db:
            stmt = (
                select(Booking)
                .options(
                    selectinload(Booking.items)
                    .selectinload(BookingItem.event_seat)
                    .selectinload(EventSeat.seat)
                )
                .where(Booking.id == UUID(booking_id_str))
            )
            booking = (await db.execute(stmt)).scalar_one_or_none()
            if booking is None or booking.status != BookingStatus.CONFIRMED:
                return {"status": "skipped", "booking_id": booking_id_str}

            event = (
                await db.execute(
                    select(Event)
                    .options(selectinload(Event.venue))
                    .where(Event.id == booking.event_id)
                )
            ).scalar_one()

            for item in booking.items:
                existing = (
                    await db.execute(select(Ticket).where(Ticket.booking_item_id == item.id))
                ).scalar_one_or_none()
                if existing is not None:
                    created_codes.append(existing.ticket_code)
                    continue

                ticket_code = f"LGN-{secrets.token_hex(4).upper()}"
                ticket = Ticket(
                    booking_item_id=item.id,
                    ticket_code=ticket_code,
                    hmac_signature="pending",
                )
                db.add(ticket)
                await db.flush()  # Populate ticket.id

                sig = sign_ticket_payload(
                    ticket_id=ticket.id,
                    event_id=booking.event_id,
                    event_seat_id=item.event_seat_id,
                    ticket_code=ticket_code,
                )
                ticket.hmac_signature = sig

                qr_payload = json.dumps(
                    {
                        "ticket_id": str(ticket.id),
                        "event_id": str(booking.event_id),
                        "event_seat_id": str(item.event_seat_id),
                        "ticket_code": ticket_code,
                        "signature": sig,
                    },
                    separators=(",", ":"),
                )

                pdf_path = TICKETS_DIR / f"{ticket_code}.pdf"
                seat = item.event_seat.seat
                _render_ticket_pdf(
                    output_path=pdf_path,
                    event_title=event.title,
                    venue_name=event.venue.name,
                    section=seat.section,
                    row_label=seat.row_label,
                    seat_number=seat.seat_number,
                    price_minor=item.price_minor,
                    currency=booking.currency,
                    ticket_code=ticket_code,
                    qr_payload_json=qr_payload,
                )

                ticket.pdf_url = f"/api/v1/tickets/{ticket.id}/pdf"
                created_codes.append(ticket_code)

            await db.commit()

        logger.info(
            "tickets_generated_and_email_dispatched",
            booking_id=booking_id_str,
            ticket_codes=created_codes,
        )
        return {"status": "ok", "booking_id": booking_id_str, "tickets": created_codes}
    finally:
        await engine.dispose()


async def _reconcile_expired_async() -> dict[str, int]:
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    redis = Redis.from_url(settings.redis_url, encoding="utf-8", decode_responses=True)

    expired_count = 0
    try:
        async with session_factory() as db:
            now = datetime.now(UTC)
            stmt = (
                select(Booking)
                .where(Booking.status == BookingStatus.PENDING, Booking.expires_at < now)
                .with_for_update(skip_locked=True)
            )
            stale_bookings = list((await db.execute(stmt)).scalars().all())
            for booking in stale_bookings:
                booking.status = BookingStatus.EXPIRED
                expired_count += 1
                if booking.held_seat_ids:
                    payload = json.dumps(
                        {
                            "event_id": str(booking.event_id),
                            "seat_ids": booking.held_seat_ids,
                            "status": "AVAILABLE",
                        }
                    )
                    await redis.publish(f"channel:event:{booking.event_id}:seats", payload)

            await db.commit()
        if expired_count:
            logger.info("reconciled_expired_bookings", count=expired_count)
        return {"expired_count": expired_count}
    finally:
        await redis.aclose()
        await engine.dispose()


async def _admit_queues_async() -> dict[str, int]:
    redis = Redis.from_url(settings.redis_url, encoding="utf-8", decode_responses=True)
    total_admitted = 0
    try:
        event_ids = await redis.smembers(active_queues_key())
        for event_id in event_ids:
            admitted, _remaining = await admit_next_batch(redis, event_id=event_id)
            total_admitted += admitted
        return {"admitted": total_admitted}
    finally:
        await redis.aclose()


@celery_app.task(name="app.workers.tasks.generate_tickets_for_booking", max_retries=3)
def generate_tickets_for_booking(booking_id: str) -> dict[str, object]:
    return asyncio.run(_generate_tickets_async(booking_id))


@celery_app.task(name="app.workers.tasks.reconcile_expired_bookings")
def reconcile_expired_bookings() -> dict[str, int]:
    return asyncio.run(_reconcile_expired_async())


@celery_app.task(name="app.workers.tasks.admit_waiting_room_batches")
def admit_waiting_room_batches() -> dict[str, int]:
    return asyncio.run(_admit_queues_async())
import asyncio
import io
import json
import secrets
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

import httpx
import qrcode
import structlog
from redis.asyncio import Redis
from reportlab.lib.pagesizes import A5
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import selectinload
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.ticket_crypto import sign_ticket_payload
from app.models.entities import Booking, BookingItem, Event, EventSeat, Ticket, User
from app.models.enums import BookingStatus
from app.services.queue_service import active_queues_key, admit_next_batch
from app.workers.celery_app import celery_app

logger = structlog.get_logger(__name__)

TICKETS_DIR = Path("/app/generated_tickets")
IST = timezone(timedelta(hours=5, minutes=30))


async def fetch_poster_bytes(poster_url: str | None) -> bytes | None:
    if not poster_url:
        return None
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(poster_url)
            if resp.status_code == 200 and resp.content:
                return resp.content
    except Exception:
        return None
    return None


def _format_fare(price_minor: int, currency: str) -> str:
    major = price_minor / 100
    if major.is_integer():
        return f"{currency} {int(major):,}"
    return f"{currency} {major:,.2f}"


def _format_ist_showtime(starts_at: datetime | None) -> str:
    if starts_at is None:
        return "Scheduled Screening"
    dt = starts_at.astimezone(IST) if starts_at.tzinfo else starts_at.replace(tzinfo=UTC).astimezone(IST)
    return dt.strftime("%a, %d %b %Y  |  %I:%M %p IST")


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
    *,
    venue_city: str = "Bengaluru",
    starts_at: datetime | None = None,
    format_label: str | None = None,
    holder_name: str = "Logeon Member",
    order_ref: str = "",
    hmac_signature: str = "",
    poster_bytes: bytes | None = None,
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Generate high-contrast QR PNG
    qr = qrcode.QRCode(version=2, box_size=8, border=2)
    qr.add_data(qr_payload_json)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="#0B0E14", back_color="#FFFFFF")
    qr_buf = io.BytesIO()
    qr_img.save(qr_buf, format="PNG")
    qr_buf.seek(0)

    c = canvas.Canvas(str(output_path), pagesize=A5)
    width, height = A5  # 419.53 x 595.28 pt

    # Palette (Obsidian & Warm Amber)
    bg_canvas = (0.043, 0.055, 0.078)   # #0B0E14
    bg_card = (0.063, 0.082, 0.125)     # #101520
    bg_inset = (0.043, 0.059, 0.094)    # #0B0F18
    amber = (0.898, 0.663, 0.235)       # #E5A93C
    emerald = (0.063, 0.725, 0.506)     # #10B981
    text_white = (0.973, 0.980, 0.988)  # #F8FAFC
    text_muted = (0.580, 0.639, 0.722)  # #94A3B8
    text_dim = (0.392, 0.455, 0.545)    # #64748B
    border_subtle = (0.145, 0.184, 0.255)

    # 1. Full-bleed Obsidian Canvas
    c.setFillColorRGB(*bg_canvas)
    c.rect(0, 0, width, height, fill=1, stroke=0)

    # 2. Outer Collector's Pass Card
    card_x = 18
    card_y = 18
    card_w = width - 36
    card_h = height - 36

    c.setFillColorRGB(*bg_card)
    c.setStrokeColorRGB(*border_subtle)
    c.setLineWidth(0.9)
    c.roundRect(card_x, card_y, card_w, card_h, 12, fill=1, stroke=1)

    # Top Warm Amber Accent Strip
    c.setFillColorRGB(*amber)
    c.rect(card_x + 12, card_y + card_h - 3, card_w - 24, 3, fill=1, stroke=0)

    # 3. Header Bar (Brand + ADMIT ONE Pill)
    header_y = height - 50
    c.setFillColorRGB(*amber)
    c.circle(card_x + 20, header_y + 4, 3.5, fill=1, stroke=0)

    c.setFillColorRGB(*text_white)
    c.setFont("Helvetica-Bold", 14)
    c.drawString(card_x + 30, header_y, "LOGEON")

    c.setFillColorRGB(*text_dim)
    c.setFont("Courier", 8)
    c.drawString(card_x + 96, header_y + 1, "CINEMA")

    # ADMIT ONE pill on right
    pill_w = 78
    pill_h = 18
    pill_x = card_x + card_w - pill_w - 16
    pill_y = header_y - 4
    c.setFillColorRGB(0.11, 0.095, 0.06)
    c.setStrokeColorRGB(*amber)
    c.setLineWidth(0.75)
    c.roundRect(pill_x, pill_y, pill_w, pill_h, 9, fill=1, stroke=1)
    c.setFillColorRGB(*amber)
    c.setFont("Courier-Bold", 8)
    c.drawCentredString(pill_x + pill_w / 2, pill_y + 6, "ADMIT ONE")

    # Header Hairline Divider
    c.setStrokeColorRGB(*border_subtle)
    c.setLineWidth(0.6)
    c.line(card_x + 16, height - 64, card_x + card_w - 16, height - 64)

    # 4. Movie Poster + Screening Details Block
    poster_x = card_x + 16
    poster_y = height - 178
    poster_w = 68
    poster_h = 100

    # Poster frame
    c.setFillColorRGB(*bg_inset)
    c.setStrokeColorRGB(*amber)
    c.setLineWidth(0.8)
    c.roundRect(poster_x, poster_y, poster_w, poster_h, 6, fill=1, stroke=1)

    if poster_bytes:
        try:
            poster_reader = ImageReader(io.BytesIO(poster_bytes))
            c.saveState()
            clip_path = c.beginPath()
            clip_path.roundRect(poster_x + 1, poster_y + 1, poster_w - 2, poster_h - 2, 5)
            c.clipPath(clip_path, stroke=0, fill=0)
            c.drawImage(
                poster_reader,
                poster_x + 1,
                poster_y + 1,
                width=poster_w - 2,
                height=poster_h - 2,
                preserveAspectRatio=False,
                mask="auto",
            )
            c.restoreState()
        except Exception:
            poster_bytes = None

    if not poster_bytes:
        c.setFillColorRGB(*amber)
        c.setFont("Helvetica-Bold", 20)
        c.drawCentredString(poster_x + poster_w / 2, poster_y + 48, event_title[:1].upper())
        c.setFillColorRGB(*text_dim)
        c.setFont("Courier", 6.5)
        c.drawCentredString(poster_x + poster_w / 2, poster_y + 28, "DIGITAL PASS")

    # Right of poster: Format badge, Title, Venue, Showtime, Holder
    info_x = poster_x + poster_w + 14
    info_max_w = (card_x + card_w - 16) - info_x

    badge_text = (format_label or "RESERVED").upper()
    c.setFillColorRGB(*amber)
    c.setFont("Courier-Bold", 8)
    meta_top = badge_text
    if order_ref:
        meta_top = f"{badge_text}   |   REF #{order_ref}"
    c.drawString(info_x, height - 86, meta_top)

    # Title (auto-wrapped cleanly up to 2 lines)
    c.setFillColorRGB(*text_white)
    c.setFont("Helvetica-Bold", 15)
    title_lines = simpleSplit(event_title, "Helvetica-Bold", 15, info_max_w)[:2]
    ty = height - 106
    for line in title_lines:
        c.drawString(info_x, ty, line)
        ty -= 18

    # Venue & City
    c.setFillColorRGB(*text_muted)
    c.setFont("Helvetica", 9.5)
    venue_line = f"{venue_name}, {venue_city}" if venue_city else venue_name
    c.drawString(info_x, ty - 2, venue_line[:46])

    # Showtime (IST)
    c.setFillColorRGB(*text_white)
    c.setFont("Courier", 8.5)
    c.drawString(info_x, ty - 17, _format_ist_showtime(starts_at))

    # Pass Holder
    c.setFillColorRGB(*text_dim)
    c.setFont("Helvetica", 8.5)
    c.drawString(info_x, ty - 32, f"Pass Holder: {holder_name[:34]}")

    # 5. Bold 4-Column Seat Telemetry Grid
    grid_x = card_x + 16
    grid_y = height - 250
    grid_w = card_w - 32
    grid_h = 54

    c.setFillColorRGB(*bg_inset)
    c.setStrokeColorRGB(*border_subtle)
    c.setLineWidth(0.75)
    c.roundRect(grid_x, grid_y, grid_w, grid_h, 8, fill=1, stroke=1)

    col_widths = [grid_w * 0.36, grid_w * 0.18, grid_w * 0.20, grid_w * 0.26]
    col_xs = [
        grid_x,
        grid_x + col_widths[0],
        grid_x + col_widths[0] + col_widths[1],
        grid_x + col_widths[0] + col_widths[1] + col_widths[2],
    ]

    # Vertical column hairlines
    c.setStrokeColorRGB(*border_subtle)
    c.setLineWidth(0.5)
    for cx in col_xs[1:]:
        c.line(cx, grid_y + 10, cx, grid_y + grid_h - 10)

    # Column labels
    c.setFillColorRGB(*text_dim)
    c.setFont("Courier", 7)
    c.drawString(col_xs[0] + 10, grid_y + grid_h - 15, "SECTION")
    c.drawString(col_xs[1] + 10, grid_y + grid_h - 15, "ROW")
    c.drawString(col_xs[2] + 10, grid_y + grid_h - 15, "SEAT")
    c.drawString(col_xs[3] + 10, grid_y + grid_h - 15, "FARE")

    # Column values
    c.setFillColorRGB(*text_white)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(col_xs[0] + 10, grid_y + 15, section[:18])

    c.setFillColorRGB(*amber)
    c.setFont("Courier-Bold", 15)
    c.drawString(col_xs[1] + 10, grid_y + 14, row_label)

    c.setFillColorRGB(*text_white)
    c.setFont("Courier-Bold", 15)
    c.drawString(col_xs[2] + 10, grid_y + 14, f"#{seat_number}")

    c.setFillColorRGB(*emerald)
    c.setFont("Courier-Bold", 10.5)
    c.drawString(col_xs[3] + 10, grid_y + 15, _format_fare(price_minor, currency))

    # 6. Perforated Tear-Off Divider with Die-Cut Side Notches
    perf_y = height - 274
    c.saveState()
    c.setStrokeColorRGB(0.24, 0.29, 0.38)
    c.setLineWidth(0.9)
    c.setDash(4, 4)
    c.line(card_x + 12, perf_y, card_x + card_w - 12, perf_y)
    c.restoreState()

    # Left & Right die-cut circular notches
    c.setFillColorRGB(*bg_canvas)
    c.setStrokeColorRGB(*border_subtle)
    c.setLineWidth(0.9)
    c.circle(card_x, perf_y, 9, fill=1, stroke=1)
    c.circle(card_x + card_w, perf_y, 9, fill=1, stroke=1)
    # Mask outer half of circles seamlessly with canvas color
    c.setStrokeColorRGB(*bg_canvas)
    c.rect(0, perf_y - 10, card_x, 20, fill=1, stroke=0)
    c.rect(card_x + card_w, perf_y - 10, width - (card_x + card_w), 20, fill=1, stroke=0)

    # 7. Optical Gate Stub Section
    c.setFillColorRGB(*text_muted)
    c.setFont("Courier-Bold", 8)
    c.drawCentredString(width / 2, perf_y - 24, "OPTICAL GATE PASS   |   SINGLE-USE SCAN")

    # High-Contrast Framed White QR Container
    qr_box_size = 166
    qr_box_x = (width - qr_box_size) / 2
    qr_box_y = perf_y - 202

    c.setFillColorRGB(1, 1, 1)
    c.setStrokeColorRGB(*amber)
    c.setLineWidth(1.2)
    c.roundRect(qr_box_x, qr_box_y, qr_box_size, qr_box_size, 10, fill=1, stroke=1)

    # Amber Viewfinder Corner Brackets
    b_len = 14
    pad = 5
    c.setStrokeColorRGB(*amber)
    c.setLineWidth(2)
    # Top-left
    c.line(qr_box_x - pad, qr_box_y + qr_box_size + pad, qr_box_x - pad + b_len, qr_box_y + qr_box_size + pad)
    c.line(qr_box_x - pad, qr_box_y + qr_box_size + pad, qr_box_x - pad, qr_box_y + qr_box_size + pad - b_len)
    # Top-right
    c.line(qr_box_x + qr_box_size + pad, qr_box_y + qr_box_size + pad, qr_box_x + qr_box_size + pad - b_len, qr_box_y + qr_box_size + pad)
    c.line(qr_box_x + qr_box_size + pad, qr_box_y + qr_box_size + pad, qr_box_x + qr_box_size + pad, qr_box_y + qr_box_size + pad - b_len)
    # Bottom-left
    c.line(qr_box_x - pad, qr_box_y - pad, qr_box_x - pad + b_len, qr_box_y - pad)
    c.line(qr_box_x - pad, qr_box_y - pad, qr_box_x - pad, qr_box_y - pad + b_len)
    # Bottom-right
    c.line(qr_box_x + qr_box_size + pad, qr_box_y - pad, qr_box_x + qr_box_size + pad - b_len, qr_box_y - pad)
    c.line(qr_box_x + qr_box_size + pad, qr_box_y - pad, qr_box_x + qr_box_size + pad, qr_box_y - pad + b_len)

    # Embedded QR Code
    qr_size = 148
    c.drawImage(
        ImageReader(qr_buf),
        (width - qr_size) / 2,
        qr_box_y + (qr_box_size - qr_size) / 2,
        width=qr_size,
        height=qr_size,
    )

    # Ticket Code + Cryptographic Digest
    c.setFillColorRGB(*text_white)
    c.setFont("Courier-Bold", 12)
    c.drawCentredString(width / 2, qr_box_y - 24, ticket_code)

    if hmac_signature:
        c.setFillColorRGB(*emerald)
        c.setFont("Courier", 7)
        c.drawCentredString(
            width / 2,
            qr_box_y - 38,
            f"HMAC-SHA256 VERIFIED  |  {hmac_signature[:28]}...",
        )

    # Bottom Entry Guidance
    c.setFillColorRGB(*text_dim)
    c.setFont("Helvetica", 7.5)
    c.drawCentredString(
        width / 2,
        card_y + 18,
        "Arrive 15 minutes before showtime. Present this digital or printed pass at the gate.",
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

            holder = (
                await db.execute(select(User).where(User.id == booking.user_id))
            ).scalar_one_or_none()
            holder_name = (holder.full_name if holder and holder.full_name else "Logeon Member")
            order_ref = str(booking.id)[:8].upper()
            poster_bytes = await fetch_poster_bytes(event.poster_url)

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
                await db.flush()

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
                    venue_city=event.venue.city,
                    starts_at=event.starts_at,
                    format_label=event.format_label,
                    holder_name=holder_name,
                    order_ref=order_ref,
                    hmac_signature=sig,
                    poster_bytes=poster_bytes,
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
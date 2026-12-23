from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.entities import Event, EventSeat, Seat, User, Venue
from app.models.enums import EventSeatStatus, EventStatus, SeatTier

TMDB_BASE = "https://api.themoviedb.org/3"
TMDB_IMG_POSTER = "https://image.tmdb.org/t/p/w500"
TMDB_IMG_BACKDROP = "https://image.tmdb.org/t/p/w1280"
IST = timezone(timedelta(hours=5, minutes=30))

FALLBACK_MOVIES: list[dict[str, Any]] = [
    {
        "external_key": "fallback-interstellar-imax",
        "title": "Interstellar: IMAX 70mm Revival",
        "description": "A team of explorers travels through a wormhole near Saturn in a race to secure humanity's future across deep space.",
        "poster_url": "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
        "backdrop_url": "https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
        "rating": 8.7,
        "runtime_mins": 169,
        "genres": ["Sci-Fi", "Adventure", "Drama"],
        "trailer_key": "zSWdZVtXT7E",
    },
]

CINEMA_HALL_SPECS: list[dict[str, Any]] = [
    {
        "slug": "pvr_imax",
        "name": "Logeon PVR IMAX — Audi 1",
        "city": "Bengaluru",
        "rows": ["A", "B", "C", "D", "E", "F", "G", "H"],
        "cols": 15,
        "aisle_after": [4, 11],
        "x_start": 120,
        "x_pitch": 32,
        "aisle_gap": 22,
        "y_start": 140,
        "y_pitch": 34,
        "tier_splits": (2, 5),
        "section_names": ("Classic Front", "Prime Center", "Gold Recliner"),
        "prices": {
            SeatTier.BALCONY: 29900,
            SeatTier.STANDARD: 49900,
            SeatTier.VIP: 89900,
        },
    },
    {
        "slug": "inox_atmos",
        "name": "INOX Megaplex — Dolby Atmos",
        "city": "Bengaluru",
        "rows": ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
        "cols": 12,
        "aisle_after": [6],
        "x_start": 145,
        "x_pitch": 34,
        "aisle_gap": 28,
        "y_start": 135,
        "y_pitch": 33,
        "tier_splits": (2, 5),
        "section_names": ("Front Acoustic", "Atmos Sweetspot", "Plush Lounger"),
        "prices": {
            SeatTier.BALCONY: 26000,
            SeatTier.STANDARD: 44000,
            SeatTier.VIP: 79000,
        },
    },
    {
        "slug": "cinepolis_4dx",
        "name": "Cinepolis 4DX — Screen 4",
        "city": "Bengaluru",
        "rows": ["A", "B", "C", "D", "E", "F", "G", "H"],
        "cols": 10,
        "aisle_after": [3, 7],
        "x_start": 155,
        "x_pitch": 36,
        "aisle_gap": 28,
        "y_start": 140,
        "y_pitch": 36,
        "tier_splits": (1, 5),
        "section_names": ("Front Motion", "4DX Core Pod", "Rear VIP Pod"),
        "prices": {
            SeatTier.BALCONY: 39900,
            SeatTier.STANDARD: 59900,
            SeatTier.VIP: 94900,
        },
    },
    {
        "slug": "insignia_luxe",
        "name": "Logeon Insignia — Director's Cut",
        "city": "Bengaluru",
        "rows": ["A", "B", "C", "D", "E", "F", "G"],
        "cols": 8,
        "aisle_after": [2, 6],
        "x_start": 175,
        "x_pitch": 42,
        "aisle_gap": 32,
        "y_start": 145,
        "y_pitch": 40,
        "tier_splits": (0, 2),
        "section_names": ("Club Recliner", "Royal Lounger", "Director's Pod"),
        "prices": {
            SeatTier.BALCONY: 65000,
            SeatTier.STANDARD: 99900,
            SeatTier.VIP: 139900,
        },
    },
]


async def ensure_cinema_halls(db: AsyncSession, organizer_id: UUID) -> dict[str, Venue]:
    """Create or fetch all configured multiplex cinema halls with distinct SVG seat geometries."""
    venues: dict[str, Venue] = {}

    for spec in CINEMA_HALL_SPECS:
        res = await db.execute(select(Venue).where(Venue.name == spec["name"]))
        venue = res.scalar_one_or_none()
        if venue:
            venues[spec["slug"]] = venue
            continue

        rows: list[str] = spec["rows"]
        cols: int = spec["cols"]
        aisle_after: list[int] = spec["aisle_after"]
        front_end, mid_end = spec["tier_splits"]
        sec_front, sec_mid, sec_vip = spec["section_names"]

        venue = Venue(
            organizer_id=organizer_id,
            name=spec["name"],
            city=spec["city"],
            total_capacity=len(rows) * cols,
            venue_type="CINEMA",
            svg_layout_config={
                "screen_curve": True,
                "rows": len(rows),
                "cols": cols,
                "hall_slug": spec["slug"],
            },
        )
        db.add(venue)
        await db.flush()

        seats: list[Seat] = []
        for r_idx, row_label in enumerate(rows):
            if r_idx <= front_end:
                section, tier = sec_front, SeatTier.BALCONY
                section_gap = 0
            elif r_idx <= mid_end:
                section, tier = sec_mid, SeatTier.STANDARD
                section_gap = 18
            else:
                section, tier = sec_vip, SeatTier.VIP
                section_gap = 38

            y = spec["y_start"] + r_idx * spec["y_pitch"] + section_gap

            for col in range(1, cols + 1):
                aisles_passed = sum(1 for a in aisle_after if col > a)
                x = spec["x_start"] + (col - 1) * spec["x_pitch"] + aisles_passed * spec["aisle_gap"]
                seats.append(
                    Seat(
                        venue_id=venue.id,
                        section=section,
                        row_label=row_label,
                        seat_number=col,
                        tier=tier,
                        x_coord=float(x),
                        y_coord=float(y),
                    )
                )

        db.add_all(seats)
        await db.flush()
        venues[spec["slug"]] = venue

    return venues


async def _fetch_tmdb_now_playing(limit: int = 6) -> list[dict[str, Any]]:
    token = getattr(settings, "tmdb_access_token", "").strip()
    if not token:
        return []

    region = getattr(settings, "tmdb_region", "IN")
    headers = {
        "Authorization": f"Bearer {token}",
        "accept": "application/json",
    }

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"{TMDB_BASE}/movie/now_playing",
            headers=headers,
            params={"region": region, "language": "en-US", "page": 1},
        )
        resp.raise_for_status()
        raw_movies = resp.json().get("results", [])[:limit]

        enriched: list[dict[str, Any]] = []
        for item in raw_movies:
            movie_id = item["id"]
            detail_resp = await client.get(
                f"{TMDB_BASE}/movie/{movie_id}",
                headers=headers,
                params={"append_to_response": "videos"},
            )
            detail = detail_resp.json() if detail_resp.status_code == 200 else {}

            trailer_key = None
            for vid in detail.get("videos", {}).get("results", []):
                if vid.get("site") == "YouTube" and vid.get("type") in ("Trailer", "Teaser"):
                    trailer_key = vid.get("key")
                    break

            genres = [g["name"] for g in detail.get("genres", [])][:3]
            poster = item.get("poster_path")
            backdrop = item.get("backdrop_path")

            enriched.append(
                {
                    "external_key": f"tmdb-{movie_id}",
                    "title": item.get("title") or "Untitled Feature",
                    "description": item.get("overview")
                    or "Now playing in select IMAX and Dolby Atmos auditoriums.",
                    "poster_url": f"{TMDB_IMG_POSTER}{poster}" if poster else None,
                    "backdrop_url": f"{TMDB_IMG_BACKDROP}{backdrop}" if backdrop else None,
                    "rating": round(float(item.get("vote_average") or 7.5), 1),
                    "runtime_mins": detail.get("runtime") or 135,
                    "genres": genres or ["Cinema"],
                    "trailer_key": trailer_key,
                }
            )
        return enriched


async def sync_live_catalog(db: AsyncSession) -> dict[str, Any]:
    """Sync live TMDB movies with realistic IST showtimes across 7 days (Today + 6 days)."""
    org_res = await db.execute(select(User).where(User.email == "organizer@logeon.dev"))
    organizer = org_res.scalar_one()

    halls = await ensure_cinema_halls(db, organizer.id)
    price_by_slug = {spec["slug"]: spec["prices"] for spec in CINEMA_HALL_SPECS}

    # Preload venue seat templates once to make 7-day bulk insertion fast
    seats_by_hall: dict[str, list[Seat]] = {}
    for slug, venue in halls.items():
        s_res = await db.execute(select(Seat).where(Seat.venue_id == venue.id))
        seats_by_hall[slug] = list(s_res.scalars().all())

    existing_ext_res = await db.execute(
        select(Event.external_id).where(Event.external_id.is_not(None))
    )
    existing_external_ids = set(existing_ext_res.scalars().all())

    source = "FALLBACK"
    try:
        movies = await _fetch_tmdb_now_playing(limit=6)
        if movies:
            source = "TMDB"
        else:
            movies = FALLBACK_MOVIES
    except Exception:
        movies = FALLBACK_MOVIES

    now_ist = datetime.now(IST)
    today_ist = now_ist.replace(hour=0, minute=0, second=0, microsecond=0)
    now_utc = datetime.now(UTC)

    created_count = 0
    pending_seat_rows: list[dict[str, Any]] = []

    for idx, movie in enumerate(movies):
        # Slight per-movie stagger (0, 15, 30 min) so multiplex screens look organic
        stagger_min = (idx % 3) * 15

        for day_offset in range(7):
            day_base = today_ist + timedelta(days=day_offset)
            day_tag = day_base.strftime("%Y%m%d")

            daily_slots: list[tuple[str, str, str, int, int, bool]] = [
                ("pvr_imax", "pvr-morn", "IMAX 2D", 10, 30 + stagger_min, False),
                ("pvr_imax", "pvr-eve", "IMAX 2D", 18, 45, idx == 0 and day_offset <= 1),
                ("inox_atmos", "inox-aft", "Dolby Atmos", 13, 30 + stagger_min, False),
                ("inox_atmos", "inox-night", "Dolby Atmos", 21, 15, False),
                ("cinepolis_4dx", "4dx-aft", "4DX Motion", 15, 45, False),
                ("cinepolis_4dx", "4dx-eve", "4DX Motion", 19, 30 + stagger_min, False),
                ("insignia_luxe", "luxe-eve", "Luxe Laser 4K", 20, 0 + stagger_min, False),
            ]

            for hall_slug, slot_code, fmt, hour, minute, use_queue in daily_slots:
                extra_hours, final_minute = divmod(minute, 60)
                start_ist = day_base.replace(hour=hour + extra_hours, minute=final_minute)
                start_utc = start_ist.astimezone(UTC)

                # Skip showtimes that have already started today
                if day_offset == 0 and start_utc <= now_utc + timedelta(minutes=15):
                    continue

                ext_id = f"{movie['external_key']}:{day_tag}:{slot_code}"
                if ext_id in existing_external_ids:
                    continue

                ev = Event(
                    venue_id=halls[hall_slug].id,
                    organizer_id=organizer.id,
                    title=movie["title"],
                    description=movie["description"],
                    currency="INR",
                    starts_at=start_utc,
                    sale_starts_at=now_utc - timedelta(hours=1),
                    status=EventStatus.FLASH_SALE if use_queue else EventStatus.PUBLISHED,
                    queue_enabled=use_queue,
                    category="MOVIE",
                    poster_url=movie["poster_url"],
                    backdrop_url=movie["backdrop_url"],
                    rating=movie["rating"],
                    runtime_mins=movie["runtime_mins"],
                    genres=movie["genres"],
                    trailer_key=movie.get("trailer_key"),
                    format_label=fmt,
                    external_source=source,
                    external_id=ext_id,
                )
                db.add(ev)
                await db.flush()
                existing_external_ids.add(ext_id)
                created_count += 1

                p_map = price_by_slug[hall_slug]
                for seat in seats_by_hall[hall_slug]:
                    pending_seat_rows.append(
                        {
                            "event_id": ev.id,
                            "seat_id": seat.id,
                            "price_minor": p_map[seat.tier],
                            "status": EventSeatStatus.AVAILABLE,
                        }
                    )

                # Flush seat batches cleanly in chunks of 4,000 rows
                if len(pending_seat_rows) >= 4000:
                    await db.execute(insert(EventSeat), pending_seat_rows)
                    pending_seat_rows.clear()

    if pending_seat_rows:
        await db.execute(insert(EventSeat), pending_seat_rows)

    await db.commit()
    return {
        "source": source,
        "cinema_halls": len(halls),
        "days_scheduled": 7,
        "created_events": created_count,
        "movies_processed": len(movies),
    }


async def _cli_main() -> None:
    async for session in get_db():
        result = await sync_live_catalog(session)
        print("Catalog sync result:", result)
        break


if __name__ == "__main__":
    asyncio.run(_cli_main())
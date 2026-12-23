from __future__ import annotations

import json
from typing import Any
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.database import get_db
from app.core.redis import get_redis
from app.models.entities import Event, EventSeat
from app.models.enums import EventSeatStatus

router = APIRouter(prefix="/titles", tags=["Titles"])

TMDB_BASE = "https://api.themoviedb.org/3"
TMDB_PROFILE_IMG = "https://image.tmdb.org/t/p/w185"


def _extract_tmdb_id(external_id: str | None) -> str | None:
    if not external_id or not external_id.startswith("tmdb-"):
        return None
    head = external_id.split(":")[0]
    raw = head.replace("tmdb-", "").strip()
    return raw if raw.isdigit() else None


def _extract_certification(release_dates: dict[str, Any]) -> str | None:
    results = release_dates.get("results") or []
    for preferred in ("IN", "US", "GB"):
        for entry in results:
            if entry.get("iso_3166_1") == preferred:
                for rd in entry.get("release_dates") or []:
                    cert = (rd.get("certification") or "").strip()
                    if cert:
                        return cert
    return None


async def _fetch_tmdb_details(tmdb_id: str) -> dict[str, Any]:
    redis = get_redis()
    cache_key = f"cache:tmdb:title_details:{tmdb_id}"
    cached = await redis.get(cache_key)
    if cached:
        try:
            return json.loads(cached)
        except Exception:
            pass

    token = getattr(settings, "tmdb_access_token", "").strip()
    if not token:
        return {}

    headers = {
        "Authorization": f"Bearer {token}",
        "accept": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{TMDB_BASE}/movie/{tmdb_id}",
                headers=headers,
                params={
                    "append_to_response": "credits,videos,release_dates",
                    "language": "en-US",
                },
            )
            if resp.status_code != 200:
                return {}
            data = resp.json()
    except Exception:
        return {}

    credits = data.get("credits") or {}
    raw_cast = credits.get("cast") or []
    raw_crew = credits.get("crew") or []

    cast = [
        {
            "id": member.get("id"),
            "name": member.get("name") or "",
            "character": member.get("character") or "",
            "profile_url": (
                f"{TMDB_PROFILE_IMG}{member['profile_path']}"
                if member.get("profile_path")
                else None
            ),
        }
        for member in raw_cast[:10]
        if member.get("name")
    ]

    directors = [
        {
            "name": member.get("name") or "",
            "profile_url": (
                f"{TMDB_PROFILE_IMG}{member['profile_path']}"
                if member.get("profile_path")
                else None
            ),
        }
        for member in raw_crew
        if member.get("job") == "Director" and member.get("name")
    ][:2]

    writers = list(
        dict.fromkeys(
            member.get("name")
            for member in raw_crew
            if member.get("job") in ("Screenplay", "Writer", "Story") and member.get("name")
        )
    )[:3]

    trailer_key = None
    for vid in (data.get("videos") or {}).get("results") or []:
        if vid.get("site") == "YouTube" and vid.get("type") in ("Trailer", "Teaser"):
            trailer_key = vid.get("key")
            break

    spoken_languages = [
        lang.get("english_name") or lang.get("name")
        for lang in data.get("spoken_languages") or []
        if lang.get("english_name") or lang.get("name")
    ][:3]

    studios = [
        co.get("name")
        for co in data.get("production_companies") or []
        if co.get("name")
    ][:3]

    enriched: dict[str, Any] = {
        "tagline": (data.get("tagline") or "").strip() or None,
        "release_date": data.get("release_date") or None,
        "original_language": (data.get("original_language") or "en").upper(),
        "spoken_languages": spoken_languages,
        "certification": _extract_certification(data.get("release_dates") or {}) or "UA 13+",
        "vote_count": int(data.get("vote_count") or 0),
        "runtime_mins": data.get("runtime") or None,
        "trailer_key": trailer_key,
        "directors": directors,
        "writers": writers,
        "cast": cast,
        "studios": studios,
    }

    try:
        await redis.set(cache_key, json.dumps(enriched), ex=21600)
    except Exception:
        pass

    return enriched


@router.get("/{event_id}")
async def get_title_page_data(
    event_id: UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    primary_res = await db.execute(
        select(Event)
        .options(selectinload(Event.venue))
        .where(Event.id == event_id)
    )
    primary = primary_res.scalar_one_or_none()
    if primary is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event or title not found",
        )

    # Fetch all sibling screenings sharing the same title and category
    siblings_res = await db.execute(
        select(Event)
        .options(selectinload(Event.venue))
        .where(
            func.lower(Event.title) == primary.title.lower(),
            Event.category == primary.category,
        )
        .order_by(Event.starts_at.asc())
    )
    siblings = list(siblings_res.scalars().all())
    sibling_ids = [ev.id for ev in siblings]

    # Single aggregate query for total seats, available seats, and starting fare per showtime
    seat_stats_map: dict[UUID, dict[str, int]] = {}
    if sibling_ids:
        stats_stmt = (
            select(
                EventSeat.event_id,
                func.count(EventSeat.id).label("total_seats"),
                func.sum(
                    case(
                        (EventSeat.status == EventSeatStatus.AVAILABLE, 1),
                        else_=0,
                    )
                ).label("available_count"),
                func.sum(
                    case(
                        (EventSeat.status == EventSeatStatus.BOOKED, 1),
                        else_=0,
                    )
                ).label("booked_count"),
                func.min(EventSeat.price_minor).label("min_price_minor"),
            )
            .where(EventSeat.event_id.in_(sibling_ids))
            .group_by(EventSeat.event_id)
        )
        for row in (await db.execute(stats_stmt)).all():
            seat_stats_map[row.event_id] = {
                "total_seats": int(row.total_seats or 0),
                "available_count": int(row.available_count or 0),
                "booked_count": int(row.booked_count or 0),
                "min_price_minor": int(row.min_price_minor or 0),
            }

    tmdb_id = _extract_tmdb_id(primary.external_id)
    if tmdb_id:
        details = await _fetch_tmdb_details(tmdb_id)
    else:
        details = {
            "tagline": f"Live in {primary.venue.city} · Full Proscenium Production",
            "release_date": primary.starts_at.date().isoformat(),
            "original_language": "EN",
            "spoken_languages": ["English"],
            "certification": "ALL AGES",
            "vote_count": 0,
            "runtime_mins": primary.runtime_mins or 150,
            "trailer_key": primary.trailer_key,
            "directors": [],
            "writers": [],
            "cast": [],
            "studios": ["Logeon Live Presents"],
        }

    def serialize_showtime(ev: Event) -> dict[str, Any]:
        stats = seat_stats_map.get(
            ev.id,
            {
                "total_seats": ev.venue.total_capacity,
                "available_count": ev.venue.total_capacity,
                "booked_count": 0,
                "min_price_minor": 0,
            },
        )
        return {
            "id": str(ev.id),
            "title": ev.title,
            "currency": ev.currency,
            "starts_at": ev.starts_at.isoformat(),
            "status": ev.status.value if hasattr(ev.status, "value") else str(ev.status),
            "queue_enabled": ev.queue_enabled,
            "format_label": ev.format_label,
            "venue": {
                "id": str(ev.venue.id),
                "name": ev.venue.name,
                "city": ev.venue.city,
                "total_capacity": ev.venue.total_capacity,
                "venue_type": ev.venue.venue_type,
                "svg_layout_config": ev.venue.svg_layout_config,
            },
            **stats,
        }

    return {
        "primary": {
            "id": str(primary.id),
            "title": primary.title,
            "description": primary.description,
            "category": primary.category,
            "currency": primary.currency,
            "starts_at": primary.starts_at.isoformat(),
            "poster_url": primary.poster_url,
            "backdrop_url": primary.backdrop_url,
            "rating": primary.rating,
            "runtime_mins": details.get("runtime_mins") or primary.runtime_mins,
            "genres": primary.genres or [],
            "trailer_key": details.get("trailer_key") or primary.trailer_key,
            "format_label": primary.format_label,
            "venue": {
                "id": str(primary.venue.id),
                "name": primary.venue.name,
                "city": primary.venue.city,
                "total_capacity": primary.venue.total_capacity,
                "venue_type": primary.venue.venue_type,
            },
        },
        "details": details,
        "showtimes": [serialize_showtime(ev) for ev in siblings],
    }
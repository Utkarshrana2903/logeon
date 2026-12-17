from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.enums import EventStatus, SeatTier


class VenueSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    city: str
    total_capacity: int
    svg_layout_config: dict[str, Any]


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    description: str
    currency: str
    starts_at: datetime
    sale_starts_at: datetime
    status: EventStatus
    queue_enabled: bool
    venue: VenueSummary


class LiveSeatItem(BaseModel):
    event_seat_id: UUID
    seat_id: UUID
    section: str
    row_label: str
    seat_number: int
    tier: SeatTier
    x_coord: float
    y_coord: float
    price_minor: int
    status: Literal["AVAILABLE", "HELD", "BOOKED"]


class EventSeatMapResponse(BaseModel):
    event_id: UUID
    currency: str
    total_seats: int
    available_count: int
    held_count: int
    booked_count: int
    seats: list[LiveSeatItem]
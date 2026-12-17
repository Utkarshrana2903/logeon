from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class TicketResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    booking_item_id: UUID
    event_id: UUID
    event_seat_id: UUID
    ticket_code: str
    hmac_signature: str
    pdf_url: str | None
    checked_in_at: datetime | None
    section: str
    row_label: str
    seat_number: int
    price_minor: int


class VerifyTicketRequest(BaseModel):
    ticket_id: UUID
    event_id: UUID
    event_seat_id: UUID
    ticket_code: str
    signature: str


class VerifyTicketResponse(BaseModel):
    valid: bool
    ticket_id: UUID
    ticket_code: str
    checked_in_at: datetime
    message: str


class TierMetric(BaseModel):
    tier: str
    total: int
    booked: int
    held: int
    available: int
    revenue_minor: int


class OrganizerEventMetricsResponse(BaseModel):
    event_id: UUID
    title: str
    currency: str
    total_seats: int
    booked_seats: int
    held_seats: int
    available_seats: int
    checked_in_tickets: int
    gross_revenue_minor: int
    active_queue_depth: int
    tiers: list[TierMetric]
from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import BookingStatus


class HoldSeatsRequest(BaseModel):
    event_seat_ids: list[UUID] = Field(min_length=1, max_length=6)
    idempotency_key: str = Field(min_length=8, max_length=128)


class BookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    event_id: UUID
    status: BookingStatus
    total_amount_minor: int
    currency: str
    held_seat_ids: list[str]
    payment_provider_ref: str | None
    idempotency_key: str
    expires_at: datetime
    created_at: datetime


class CheckoutResponse(BaseModel):
    booking_id: UUID
    payment_provider_ref: str
    checkout_url: str
    amount_minor: int
    currency: str
    expires_at: datetime
    # Included in development mode so you can trigger the signed webhook easily in tests
    dev_webhook_payload: dict[str, Any] | None = None
    dev_webhook_signature: str | None = None


class PaymentWebhookPayload(BaseModel):
    event_type: str  # e.g., "payment.succeeded" | "payment.failed"
    booking_id: UUID
    payment_provider_ref: str
    amount_minor: int
    currency: str
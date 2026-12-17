import hashlib
import hmac
from uuid import UUID

from app.core.config import settings


def build_qr_message(
    ticket_id: UUID | str,
    event_id: UUID | str,
    event_seat_id: UUID | str,
    ticket_code: str,
) -> str:
    return f"{ticket_id}|{event_id}|{event_seat_id}|{ticket_code}"


def sign_ticket_payload(
    ticket_id: UUID | str,
    event_id: UUID | str,
    event_seat_id: UUID | str,
    ticket_code: str,
) -> str:
    message = build_qr_message(ticket_id, event_id, event_seat_id, ticket_code).encode("utf-8")
    secret = settings.ticket_hmac_secret.encode("utf-8")
    return hmac.new(secret, message, hashlib.sha256).hexdigest()


def verify_ticket_signature(
    ticket_id: UUID | str,
    event_id: UUID | str,
    event_seat_id: UUID | str,
    ticket_code: str,
    provided_signature: str,
) -> bool:
    expected = sign_ticket_payload(ticket_id, event_id, event_seat_id, ticket_code)
    return hmac.compare_digest(expected, provided_signature)
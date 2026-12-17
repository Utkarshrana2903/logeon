import hashlib
import hmac
import json
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from app.core.config import settings


@dataclass(frozen=True)
class CheckoutSession:
    payment_provider_ref: str
    checkout_url: str
    dev_webhook_payload: dict[str, Any] | None = None
    dev_webhook_signature: str | None = None


class PaymentProvider(ABC):
    @abstractmethod
    async def create_checkout(
        self,
        booking_id: UUID,
        amount_minor: int,
        currency: str,
        idempotency_key: str,
    ) -> CheckoutSession:
        ...

    @abstractmethod
    def verify_webhook_signature(self, raw_body: bytes, signature: str) -> bool:
        ...


class MockPaymentProvider(PaymentProvider):
    """Standalone local payment adapter with real HMAC-SHA256 webhook signing.
    Will be swapped with the Trapeza (Project 3) SDK without touching booking logic.
    """

    def __init__(self, webhook_secret: str) -> None:
        self._webhook_secret = webhook_secret.encode("utf-8")

    def sign_payload(self, raw_body: bytes) -> str:
        return hmac.new(self._webhook_secret, raw_body, hashlib.sha256).hexdigest()

    def verify_webhook_signature(self, raw_body: bytes, signature: str) -> bool:
        expected = self.sign_payload(raw_body)
        return hmac.compare_digest(expected, signature)

    async def create_checkout(
        self,
        booking_id: UUID,
        amount_minor: int,
        currency: str,
        idempotency_key: str,
    ) -> CheckoutSession:
        provider_ref = f"mock_pay_{uuid.uuid4().hex[:14]}"
        checkout_url = f"http://localhost:3000/checkout/mock/{provider_ref}"

        dev_payload: dict[str, Any] | None = None
        dev_sig: str | None = None
        if settings.environment == "development":
            dev_payload = {
                "event_type": "payment.succeeded",
                "booking_id": str(booking_id),
                "payment_provider_ref": provider_ref,
                "amount_minor": amount_minor,
                "currency": currency,
            }
            raw = json.dumps(dev_payload, separators=(",", ":")).encode("utf-8")
            dev_sig = self.sign_payload(raw)

        return CheckoutSession(
            payment_provider_ref=provider_ref,
            checkout_url=checkout_url,
            dev_webhook_payload=dev_payload,
            dev_webhook_signature=dev_sig,
        )


def get_payment_provider() -> PaymentProvider:
    return MockPaymentProvider(webhook_secret=settings.payment_webhook_secret)
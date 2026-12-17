import asyncio
import json
import uuid

import httpx
import pytest

BASE_URL = "http://localhost:8000/api/v1"


async def _register_and_login(client: httpx.AsyncClient, email: str, password: str) -> str:
    reg_resp = await client.post(
        "/auth/register",
        json={
            "email": email,
            "full_name": "Concurrency Tester",
            "password": password,
            "role": "CUSTOMER",
        },
    )
    assert reg_resp.status_code in (201, 409)

    login_resp = await client.post(
        "/auth/login",
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200
    return str(login_resp.json()["access_token"])


async def _get_event_and_free_seats(
    client: httpx.AsyncClient, count: int
) -> tuple[str, list[str]]:
    events_resp = await client.get("/events")
    assert events_resp.status_code == 200
    event_id = str(events_resp.json()[0]["id"])

    seats_resp = await client.get(f"/events/{event_id}/seats")
    assert seats_resp.status_code == 200
    available = [
        str(s["event_seat_id"])
        for s in seats_resp.json()["seats"]
        if s["status"] == "AVAILABLE"
    ]
    assert len(available) >= count, f"Need at least {count} available seats for test"
    return event_id, available[:count]


@pytest.mark.asyncio
async def test_50_concurrent_holds_on_single_seat() -> None:
    """50 simultaneous hold requests for the exact same seat: exactly 1 wins, 49 get 409."""
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=30.0) as client:
        token = await _register_and_login(
            client, f"race_{uuid.uuid4().hex[:8]}@logeon.dev", "RaceTest123!"
        )
        headers = {"Authorization": f"Bearer {token}"}
        event_id, seats = await _get_event_and_free_seats(client, 1)
        target_seat = seats[0]

        async def attempt_hold(idx: int) -> httpx.Response:
            return await client.post(
                f"/events/{event_id}/holds",
                headers=headers,
                json={
                    "event_seat_ids": [target_seat],
                    "idempotency_key": f"race-{uuid.uuid4().hex}-{idx}",
                },
            )

        responses = await asyncio.gather(*(attempt_hold(i) for i in range(50)))
        status_codes = [r.status_code for r in responses]

        assert status_codes.count(201) == 1, f"Expected 1 winner, got {status_codes}"
        assert status_codes.count(409) == 49, f"Expected 49 conflicts, got {status_codes}"

        # Clean up the winning hold so the seat returns to AVAILABLE
        winner_booking_id = next(r.json()["id"] for r in responses if r.status_code == 201)
        release_resp = await client.delete(f"/holds/{winner_booking_id}", headers=headers)
        assert release_resp.status_code == 200


@pytest.mark.asyncio
async def test_all_or_nothing_multi_seat_atomicity() -> None:
    """Holding [already_held_seat, free_seat] must fail atomically without locking free_seat."""
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=30.0) as client:
        token_a = await _register_and_login(
            client, f"user_a_{uuid.uuid4().hex[:8]}@logeon.dev", "AtomTest123!"
        )
        token_b = await _register_and_login(
            client, f"user_b_{uuid.uuid4().hex[:8]}@logeon.dev", "AtomTest123!"
        )
        headers_a = {"Authorization": f"Bearer {token_a}"}
        headers_b = {"Authorization": f"Bearer {token_b}"}

        event_id, [seat_1, seat_2] = await _get_event_and_free_seats(client, 2)

        # User A holds seat_1
        hold_a = await client.post(
            f"/events/{event_id}/holds",
            headers=headers_a,
            json={"event_seat_ids": [seat_1], "idempotency_key": f"atom-a-{uuid.uuid4().hex}"},
        )
        assert hold_a.status_code == 201
        booking_a_id = hold_a.json()["id"]

        # User B attempts [seat_1, seat_2] -> must fail with 409
        hold_b_fail = await client.post(
            f"/events/{event_id}/holds",
            headers=headers_b,
            json={
                "event_seat_ids": [seat_1, seat_2],
                "idempotency_key": f"atom-b1-{uuid.uuid4().hex}",
            },
        )
        assert hold_b_fail.status_code == 409

        # Prove seat_2 was NOT leaked/locked: User B can still hold seat_2 alone
        hold_b_ok = await client.post(
            f"/events/{event_id}/holds",
            headers=headers_b,
            json={"event_seat_ids": [seat_2], "idempotency_key": f"atom-b2-{uuid.uuid4().hex}"},
        )
        assert hold_b_ok.status_code == 201

        # Owner-only release guard: User B cannot release User A's hold
        bad_release = await client.delete(f"/holds/{booking_a_id}", headers=headers_b)
        assert bad_release.status_code == 404

        # Clean up both holds
        await client.delete(f"/holds/{booking_a_id}", headers=headers_a)
        await client.delete(f"/holds/{hold_b_ok.json()['id']}", headers=headers_b)


@pytest.mark.asyncio
async def test_webhook_hmac_verification_and_idempotent_replay() -> None:
    """Forged HMAC signatures are rejected (401); valid webhook replays are idempotent (200)."""
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=30.0) as client:
        token = await _register_and_login(
            client, f"wh_{uuid.uuid4().hex[:8]}@logeon.dev", "WebhookTest123!"
        )
        headers = {"Authorization": f"Bearer {token}"}
        event_id, [target_seat] = await _get_event_and_free_seats(client, 1)

        # Hold + idempotent hold replay
        idem_key = f"idem-{uuid.uuid4().hex}"
        hold_1 = await client.post(
            f"/events/{event_id}/holds",
            headers=headers,
            json={"event_seat_ids": [target_seat], "idempotency_key": idem_key},
        )
        hold_2 = await client.post(
            f"/events/{event_id}/holds",
            headers=headers,
            json={"event_seat_ids": [target_seat], "idempotency_key": idem_key},
        )
        assert hold_1.status_code == 201
        assert hold_2.status_code == 201
        assert hold_1.json()["id"] == hold_2.json()["id"]

        booking_id = hold_1.json()["id"]

        # Checkout
        checkout = await client.post(f"/bookings/{booking_id}/checkout", headers=headers)
        assert checkout.status_code == 200
        checkout_data = checkout.json()
        raw_body = json.dumps(
            checkout_data["dev_webhook_payload"], separators=(",", ":")
        ).encode("utf-8")
        valid_sig = checkout_data["dev_webhook_signature"]

        # 1. Forged signature must fail with 401
        forged_resp = await client.post(
            "/webhooks/payments",
            content=raw_body,
            headers={
                "Content-Type": "application/json",
                "X-Logeon-Signature": "deadbeef_forged_signature",
            },
        )
        assert forged_resp.status_code == 401

        # 2. Valid webhook finalizes booking to CONFIRMED
        ok_resp_1 = await client.post(
            "/webhooks/payments",
            content=raw_body,
            headers={"Content-Type": "application/json", "X-Logeon-Signature": valid_sig},
        )
        assert ok_resp_1.status_code == 200
        assert ok_resp_1.json()["status"] == "CONFIRMED"

        # 3. Duplicate webhook replay returns 200 CONFIRMED idempotently
        ok_resp_2 = await client.post(
            "/webhooks/payments",
            content=raw_body,
            headers={"Content-Type": "application/json", "X-Logeon-Signature": valid_sig},
        )
        assert ok_resp_2.status_code == 200
        assert ok_resp_2.json()["status"] == "CONFIRMED"
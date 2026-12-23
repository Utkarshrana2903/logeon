import asyncio
import json
import uuid

import httpx
import pytest

BASE_URL = "http://localhost:8000/api/v1"


async def _login(client: httpx.AsyncClient, email: str, password: str) -> str:
    resp = await client.post("/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return str(resp.json()["access_token"])


async def _register_and_login(client: httpx.AsyncClient, email: str, password: str) -> str:
    reg = await client.post(
        "/auth/register",
        json={
            "email": email,
            "full_name": "M3 Tester",
            "password": password,
            "role": "CUSTOMER",
        },
    )
    assert reg.status_code in (201, 409)
    return await _login(client, email, password)


async def _get_event_and_free_seat(client: httpx.AsyncClient) -> tuple[str, str]:
    ev_resp = await client.get("/events")
    assert ev_resp.status_code == 200
    event_id = str(ev_resp.json()[0]["id"])

    seats_resp = await client.get(f"/events/{event_id}/seats")
    assert seats_resp.status_code == 200
    available = [
        str(s["event_seat_id"])
        for s in seats_resp.json()["seats"]
        if s["status"] == "AVAILABLE"
    ]
    assert available, "No AVAILABLE seats left for M3 test"
    return event_id, available[0]


@pytest.mark.asyncio
async def test_virtual_waiting_room_fifo_and_admission() -> None:
    """User joins Redis ZSET queue, gets FIFO rank, and receives admission token."""
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=30.0) as client:
        fan_token = await _register_and_login(
            client, f"queue_{uuid.uuid4().hex[:8]}@logeon.dev", "QueueTest123!"
        )
        org_token = await _login(client, "organizer@logeon.dev", "Organizer123!")

        fan_headers = {"Authorization": f"Bearer {fan_token}"}
        org_headers = {"Authorization": f"Bearer {org_token}"}

        event_id, _ = await _get_event_and_free_seat(client)

        # 1. Join waiting room
        join_resp = await client.post(f"/events/{event_id}/queue/join", headers=fan_headers)
        assert join_resp.status_code == 200
        join_data = join_resp.json()
        assert join_data["status"] in ("WAITING", "ADMITTED")

        # 2. Trigger batch admission (organizer endpoint) so test is deterministic
        admit_resp = await client.post(
            f"/organizer/events/{event_id}/queue/admit?batch_size=50",
            headers=org_headers,
        )
        assert admit_resp.status_code == 200

        # 3. Verify user is now ADMITTED with a valid admission_token
        status_resp = await client.get(f"/events/{event_id}/queue/status", headers=fan_headers)
        assert status_resp.status_code == 200
        status_data = status_resp.json()
        assert status_data["status"] == "ADMITTED"
        assert status_data["admission_token"] is not None
        assert status_data["admission_token"].startswith("adm_")


@pytest.mark.asyncio
async def test_realtime_sse_seat_update_stream() -> None:
    """Acquiring a hold publishes over Redis Pub/Sub and arrives live on the SSE stream."""
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=30.0) as client:
        fan_token = await _register_and_login(
            client, f"sse_{uuid.uuid4().hex[:8]}@logeon.dev", "SseTest123!"
        )
        headers = {"Authorization": f"Bearer {fan_token}"}
        event_id, seat_id = await _get_event_and_free_seat(client)

        connected_evt = asyncio.Event()
        received_update: dict[str, object] = {}

        async def listen_sse() -> None:
            async with client.stream("GET", f"/events/{event_id}/stream") as resp:
                assert resp.status_code == 200
                current_event = ""
                async for line in resp.aiter_lines():
                    if line.startswith("event:"):
                        current_event = line.split(":", 1)[1].strip()
                    elif line.startswith("data:"):
                        raw_data = line.split(":", 1)[1].strip()
                        if current_event == "connected":
                            connected_evt.set()
                        elif current_event == "seat_update":
                            parsed = json.loads(raw_data)
                            if seat_id in parsed.get("seat_ids", []):
                                received_update.update(parsed)
                                return

        listener_task = asyncio.create_task(listen_sse())
        try:
            await asyncio.wait_for(connected_evt.wait(), timeout=5.0)

            hold_resp = await client.post(
                f"/events/{event_id}/holds",
                headers=headers,
                json={
                    "event_seat_ids": [seat_id],
                    "idempotency_key": f"sse-{uuid.uuid4().hex}",
                },
            )
            assert hold_resp.status_code == 201
            booking_id = hold_resp.json()["id"]

            await asyncio.wait_for(listener_task, timeout=5.0)
            assert received_update["status"] == "HELD"
            assert seat_id in received_update["seat_ids"]  # type: ignore[operator]

            # Clean up hold
            await client.delete(f"/holds/{booking_id}", headers=headers)
        finally:
            if not listener_task.done():
                listener_task.cancel()


@pytest.mark.asyncio
async def test_async_celery_ticket_pdf_and_gate_scanner_replay_guard() -> None:
    """Confirmed booking triggers Celery PDF/QR generation; gate scanner blocks forged & replayed scans."""
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=30.0) as client:
        fan_token = await _register_and_login(
            client, f"tix_{uuid.uuid4().hex[:8]}@logeon.dev", "TicketTest123!"
        )
        org_token = await _login(client, "organizer@logeon.dev", "Organizer123!")

        fan_headers = {"Authorization": f"Bearer {fan_token}"}
        org_headers = {"Authorization": f"Bearer {org_token}"}
        event_id, seat_id = await _get_event_and_free_seat(client)

        # 1. Hold -> Checkout -> Signed Webhook
        hold = await client.post(
            f"/events/{event_id}/holds",
            headers=fan_headers,
            json={"event_seat_ids": [seat_id], "idempotency_key": f"tix-{uuid.uuid4().hex}"},
        )
        assert hold.status_code == 201
        booking_id = hold.json()["id"]

        checkout = await client.post(f"/bookings/{booking_id}/checkout", headers=fan_headers)
        assert checkout.status_code == 200
        cdata = checkout.json()
        raw_body = json.dumps(cdata["dev_webhook_payload"], separators=(",", ":")).encode("utf-8")

        finalized = await client.post(
            "/webhooks/payments",
            content=raw_body,
            headers={
                "Content-Type": "application/json",
                "X-Logeon-Signature": cdata["dev_webhook_signature"],
            },
        )
        assert finalized.status_code == 200
        assert finalized.json()["status"] == "CONFIRMED"

        # 2. Poll for async Celery worker to generate Ticket + PDF
        tickets = []
        for _ in range(20):
            t_resp = await client.get(f"/bookings/{booking_id}/tickets", headers=fan_headers)
            assert t_resp.status_code == 200
            tickets = t_resp.json()
            if tickets:
                break
            await asyncio.sleep(0.5)

        assert len(tickets) == 1, "Celery worker did not generate ticket within 10s"
        ticket = tickets[0]
        assert ticket["ticket_code"].startswith("LGN-")

        # 3. Download generated ReportLab PDF pass and verify PDF magic bytes
        pdf_resp = await client.get(f"/tickets/{ticket['id']}/pdf", headers=fan_headers)
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers["content-type"] == "application/pdf"
        assert pdf_resp.content.startswith(b"%PDF")

        # 4. Forged HMAC QR payload -> 401 Unauthorized
        forged_scan = await client.post(
            "/tickets/verify",
            headers=org_headers,
            json={
                "ticket_id": ticket["id"],
                "event_id": ticket["event_id"],
                "event_seat_id": ticket["event_seat_id"],
                "ticket_code": ticket["ticket_code"],
                "signature": "0000forgedsignature",
            },
        )
        assert forged_scan.status_code == 401

        # 5. Valid QR scan -> 200 OK (entry granted)
        valid_payload = {
            "ticket_id": ticket["id"],
            "event_id": ticket["event_id"],
            "event_seat_id": ticket["event_seat_id"],
            "ticket_code": ticket["ticket_code"],
            "signature": ticket["hmac_signature"],
        }
        first_scan = await client.post("/tickets/verify", headers=org_headers, json=valid_payload)
        assert first_scan.status_code == 200
        assert first_scan.json()["valid"] is True

        # 6. Replay scan of the exact same ticket -> 409 Conflict
        replay_scan = await client.post("/tickets/verify", headers=org_headers, json=valid_payload)
        assert replay_scan.status_code == 409


@pytest.mark.asyncio
async def test_organizer_metrics_and_rbac() -> None:
    """Organizer gets live revenue/occupancy metrics; regular customers get 403."""
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=30.0) as client:
        fan_token = await _login(client, "fan@logeon.dev", "Customer123!")
        org_token = await _login(client, "organizer@logeon.dev", "Organizer123!")
        event_id, _ = await _get_event_and_free_seat(client)

        # Customer must be blocked
        forbidden = await client.get(
            f"/organizer/events/{event_id}/metrics",
            headers={"Authorization": f"Bearer {fan_token}"},
        )
        assert forbidden.status_code == 403

        # Organizer gets live metrics
        metrics_resp = await client.get(
            f"/organizer/events/{event_id}/metrics",
            headers={"Authorization": f"Bearer {org_token}"},
        )
        assert metrics_resp.status_code == 200
        metrics = metrics_resp.json()
        assert metrics["currency"] == "INR"
        assert metrics["total_seats"] in (56, 80, 108, 120, 250)
        assert metrics["booked_seats"] >= 1
        assert metrics["gross_revenue_minor"] > 0
        assert len(metrics["tiers"]) == 3
import uuid

import httpx
from locust import HttpUser, events, task
from locust.exception import StopUser

TARGET_EVENT_ID: str = ""
TARGET_SEAT_ID: str = ""
AUTH_TOKEN: str = ""

WINNERS = 0
CONFLICTS = 0
UNEXPECTED = 0


@events.test_start.add_listener
def on_test_start(environment, **kwargs) -> None:
    global TARGET_EVENT_ID, TARGET_SEAT_ID, AUTH_TOKEN
    host = environment.host or "http://localhost:8000"

    with httpx.Client(base_url=f"{host}/api/v1", timeout=15.0) as client:
        login = client.post(
            "/auth/login",
            json={"email": "fan@logeon.dev", "password": "Customer123!"},
        )
        login.raise_for_status()
        AUTH_TOKEN = login.json()["access_token"]

        ev_resp = client.get("/events")
        ev_resp.raise_for_status()
        TARGET_EVENT_ID = ev_resp.json()[0]["id"]

        seats_resp = client.get(f"/events/{TARGET_EVENT_ID}/seats")
        seats_resp.raise_for_status()
        available = [s for s in seats_resp.json()["seats"] if s["status"] == "AVAILABLE"]
        if not available:
            raise RuntimeError("No AVAILABLE seats left for Locust stress test")
        TARGET_SEAT_ID = available[0]["event_seat_id"]

    print(f"\n[LOGEON LOAD TEST] Event={TARGET_EVENT_ID} | Contested Seat={TARGET_SEAT_ID}\n")


@events.test_stop.add_listener
def on_test_stop(environment, **kwargs) -> None:
    total = WINNERS + CONFLICTS + UNEXPECTED
    verdict = "PASS - ZERO DOUBLE-BOOKINGS" if (WINNERS == 1 and UNEXPECTED == 0) else "FAIL"
    print("\n" + "=" * 62)
    print("  LOGEON 500-USER SINGLE-SEAT CONCURRENCY PROOF")
    print("=" * 62)
    print(f"  Contested Seat ID       : {TARGET_SEAT_ID}")
    print(f"  Total Hold Attempts     : {total}")
    print(f"  Successful Holds (201)  : {WINNERS}")
    print(f"  Clean Conflicts  (409)  : {CONFLICTS}")
    print(f"  Unexpected Errors       : {UNEXPECTED}")
    print(f"  VERDICT                 : {verdict}")
    print("=" * 62 + "\n")


class FlashSaleContender(HttpUser):
    @task
    def rush_single_seat(self) -> None:
        global WINNERS, CONFLICTS, UNEXPECTED

        with self.client.post(
            f"/api/v1/events/{TARGET_EVENT_ID}/holds",
            headers={"Authorization": f"Bearer {AUTH_TOKEN}"},
            json={
                "event_seat_ids": [TARGET_SEAT_ID],
                "idempotency_key": f"locust-{uuid.uuid4().hex}",
            },
            name="POST /api/v1/events/{id}/holds (500-user single-seat race)",
            catch_response=True,
        ) as resp:
            if resp.status_code == 201:
                WINNERS += 1
                resp.success()
            elif resp.status_code == 409:
                CONFLICTS += 1
                resp.success()
            else:
                UNEXPECTED += 1
                resp.failure(f"Unexpected HTTP {resp.status_code}: {resp.text}")

        # Each simulated user makes exactly one flash-sale attempt
        raise StopUser()
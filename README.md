<p align="center">
  <img src="./docs/assets/logeon-banner.png" alt="Logeon — High-Concurrency Event Ticketing & Flash-Sale Platform" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.12" />
  <img src="https://img.shields.io/badge/FastAPI-Async%20ASGI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/PostgreSQL-16%20ACID-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Redis-7%20Lua%20Locks-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis 7" />
  <img src="https://img.shields.io/badge/RabbitMQ%20%2B%20Celery-Async%20Workers-FF6600?style=for-the-badge&logo=rabbitmq&logoColor=white" alt="RabbitMQ and Celery" />
  <img src="https://img.shields.io/badge/Next.js%2016-App%20Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
</p>

---

## Overview & Etymology

**Logeon** _(from ancient Greek **logeion** — λογεῖον, the raised wooden or stone stage in classical Greek theaters)_ is a production-grade, full-stack live-event ticketing and flash-sale platform engineered to solve one of the hardest problems in backend systems: **extreme write contention on finite, indivisible inventory**.

When a major stadium tour opens at 10:00 AM, thousands of fans contend for the exact same front-row seats within the same millisecond. Standard CRUD architectures fail catastrophically under this workload—causing **double-bookings (lost updates)**, **database connection-pool exhaustion**, **deadlocks on multi-seat orders**, and **orphaned seats stuck in limbo** when buyers abandon checkout.

Logeon is architected from first principles to guarantee **zero double-bookings**, **atomic hold contention handling**, **fair backpressure during traffic spikes**, and **non-blocking post-purchase fulfillment**.

> **Part of a 3-Project Classical Greek Backend Engineering Ecosystem**
>
> 1. **Logeon** _(The Stage — Event Ticketing)_: Concurrency control, distributed Redis Lua locking, strict ACID row locks, flash-sale backpressure, and async worker pipelines.
> 2. **Dromos** _(The Course — Hyperlocal Delivery)_: Horizontally scaled WebSockets, Redis Geospatial rider dispatch, and event-driven state machines.
> 3. **Trapeza** _(The Banker's Table — Mini-Stripe Payment Gateway)_: Multi-tenant B2B payment infrastructure with an immutable double-entry ledger, idempotent charges, rate limiting, and signed webhooks.
>
> Logeon isolates all payment logic behind a swappable `PaymentProvider` interface—running standalone today with a signed mock adapter, and plugging directly into **Trapeza** later with zero changes to the seat-booking engine.

---

## Systems Architecture

```text
                              ┌──────────────────────────────────────────────┐
                              │       Next.js 16 Frontend (App Router)       │
                              │ Box Office • Queue • Live SVG Map • Scanner  │
                              └─────────────────────┬────────────────────────┘
                                                    │ REST + SSE / WebSocket
                                                    ▼
                              ┌──────────────────────────────────────────────┐
                              │          FastAPI Async ASGI Server           │
                              │     Argon2id + JWT RBAC • Pydantic v2        │
                              └───┬─────────────────┬────────────────────┬───┘
                                  │                 │                    │
         Phase 1 (Fast Locks,     │                 │ Phase 2 (ACID      │ Async Fulfillment
         Queue, Cache, Pub/Sub)   │                 │ Finalization)      │ (Decoupled I/O)
                                  ▼                 ▼                    ▼
                    ┌──────────────────┐   ┌───────────────┐    ┌──────────────┐
                    │     Redis 7      │   │ PostgreSQL 16 │    │   RabbitMQ   │
                    │                  │   │               │    │              │
                    │ • Lua Seat Holds │   │ • FOR UPDATE  │    │ • Ticket PDF │
                    │ • ZSET Queue     │   │   (sorted ID) │    │ • HMAC QR    │
                    │ • Catalog Cache  │   │ • UNIQUE Seat │    │ • Emails     │
                    │ • Pub/Sub Fanout │   │   Constraint  │    │ • Reconcile  │
                    └──────────────────┘   └───────┬───────┘    └──────┬───────┘
                                                   │                   │
                                                   │                   ▼
                                                   │            ┌──────────────┐
                                                   └───────────►│Celery Workers│
                                                                │  + Beat      │
                                                                └──────────────┘
```

---

## Core Systems Theory & Engineering Decisions

### 1. Why Naive Database Locking Fails During Flash Sales

In a naive ticketing system, clicking a seat immediately writes `status = 'HELD'` to PostgreSQL. During a flash sale, thousands of users select, deselect, and abandon seats every second. Writing all of that transient churn directly to disk triggers massive **MVCC dead-tuple bloat**, **WAL write amplification**, and **lock-wait pileups** that exhaust the database connection pool before a single payment even completes.

### 2. Two-Phase Seat Locking (Speed Layer + Truth Layer)

Logeon decouples **ephemeral intent** from **permanent ownership**:

- **Phase 1 — Atomic In-Memory Holds (Redis Lua):** When a user selects one or more seats, FastAPI executes an atomic Lua script inside Redis's single-threaded event loop (`SET NX EX 600`). Because Lua scripts execute indivisibly without interleaving, multi-seat holds are **all-or-nothing**: if 1 of 4 seats is already held, none are locked and the API returns `409 Conflict` in milliseconds without touching PostgreSQL. If the buyer closes their browser, Redis's native TTL automatically reclaims the seat after 10 minutes.
- **Phase 2 — Pessimistic ACID Finalization (PostgreSQL):** Redis is treated strictly as a _concurrency shield_, never as the final source of truth. When payment succeeds via an HMAC-verified webhook, Logeon opens a PostgreSQL transaction and acquires row-level locks via:

  ```sql
  SELECT * FROM event_seats
  WHERE id = ANY(:seat_ids)
  ORDER BY id ASC
  FOR UPDATE;
  ```

- **Deadlock Prevention:** Sorting `seat_ids` in deterministic ascending order before locking guarantees that two concurrent multi-seat transactions can never form a circular lock-wait graph.
- **Structural Uniqueness Guard:** `booking_items` enforces `UNIQUE(event_seat_id)`. Even in a catastrophic scenario where Redis restarts and loses all volatile hold keys mid-sale, PostgreSQL physically rejects any duplicate booking at the storage-engine level.

### 3. Flash-Sale Backpressure (Virtual Waiting Room)

Rather than letting 10,000 simultaneous drop-day requests hammer the seat-map endpoint, flash-sale events route users into a **Redis Sorted Set (`ZSET`)** keyed by arrival timestamp (`score = epoch_ms`). A Celery Beat admission controller pops batches every 5 seconds at a safe, configurable rate and issues 15-minute signed admission tokens (`admitted:{event_id}:{user_id}`). Users see their live FIFO rank (`ZRANK`) and ETA without overloading the API.

### 4. Exact Financial Arithmetic (INR in Integer Paise)

Floating-point IEEE-754 types (`float` / `DOUBLE PRECISION`) introduce binary rounding drift (e.g., `0.1 + 0.2 != 0.3`). Logeon stores every monetary value as an **exact integer in minor units (paise, where `1 INR = 100 paise`)** paired with an explicit ISO-4217 `currency` column (defaulting to `"INR"`) on `events` and `bookings`. This keeps accounting exact and prepares the schema for multi-currency settlement in **Trapeza**.

### 5. Idempotency & Stateless Cryptographic Verification

- **Idempotent Webhooks:** Payment webhooks carry an `idempotency_key` backed by a `UNIQUE` index on `bookings`, ensuring network retries never double-confirm seats or trigger duplicate ticket jobs.
- **1-Per-Seat Tamper-Proof Gate Passes:** Each confirmed seat produces an individual digital pass (`LGN-` ticket code) embedding an **HMAC-SHA256 signature** computed over `(ticket_id, event_id, event_seat_id)` using a server-side secret. This enables independent gate arrival, single-seat transfers, stateless forgery rejection (`401 Unauthorized`), and atomic `SELECT ... FOR UPDATE` check-in locking (`409 Conflict` on replay scans).

### 6. Decoupled Asynchronous Post-Booking Pipeline

PDF rendering (ReportLab), QR image generation, and email dispatch are CPU- and I/O-heavy operations that have no place inside a synchronous HTTP checkout transaction. Once PostgreSQL commits `BookingStatus.CONFIRMED`, FastAPI publishes a lightweight task message to **RabbitMQ** and returns immediately, while **Celery** workers assemble the ticket asynchronously with `acks_late=True` for crash resilience.

---

## Database Schema & Key Invariants

| Table           | Purpose                                                                      | Critical Integrity Guard                                    |
| :-------------- | :--------------------------------------------------------------------------- | :---------------------------------------------------------- |
| `users`         | Accounts & RBAC (`CUSTOMER`, `ORGANIZER`, `ADMIN`)                           | `UNIQUE(email)`, Argon2id password hashes                   |
| `venues`        | Stadium metadata + SVG canvas layout (`JSONB`)                               | Indexed by `organizer_id`                                   |
| `seats`         | Physical seats with SVG `(x, y)` coordinates & tier                          | `UNIQUE(venue_id, section, row_label, seat_number)`         |
| `events`        | Showtimes, `currency` (`INR`), flash-sale flag                               | Composite `INDEX(status, starts_at)`                        |
| `event_seats`   | Per-event seat inventory, price in paise, status                             | `UNIQUE(event_id, seat_id)`, `INDEX(event_id, status)`      |
| `bookings`      | Reservation lifecycle (`PENDING` → `CONFIRMED` / `EXPIRED`), `held_seat_ids` | `UNIQUE(idempotency_key)`, `INDEX(status, expires_at)`      |
| `booking_items` | Finalized seat ownership rows                                                | **`UNIQUE(event_seat_id)`** _(hard double-booking barrier)_ |
| `tickets`       | Issued passes, HMAC signatures, gate check-in timestamp                      | `UNIQUE(booking_item_id)`, `UNIQUE(ticket_code)`            |

---

## Tech Stack

| Layer                    | Technologies                                                                                               |
| :----------------------- | :--------------------------------------------------------------------------------------------------------- |
| **Backend API**          | Python 3.12, FastAPI (Async ASGI), Uvicorn, Pydantic v2, `uv`, Ruff, Mypy                                  |
| **Primary Database**     | PostgreSQL 16 + `asyncpg`, SQLAlchemy 2.0 (Async), Alembic                                                 |
| **Locks, Queue & Cache** | Redis 7 (`redis.asyncio`) + Atomic Lua Scripts + Redis Pub/Sub                                             |
| **Messaging & Workers**  | RabbitMQ 3.13 + Celery (Workers + Beat) + ReportLab (A5 PDF generation)                                    |
| **Security**             | Argon2id (`argon2-cffi`), PyJWT (Access/Refresh tokens), HMAC-SHA256                                       |
| **Frontend**             | Next.js 16 (App Router), TypeScript, Tailwind CSS, TanStack Query, Zustand, `lucide-react`, `qrcode.react` |
| **Testing & Load**       | `pytest`, `pytest-asyncio`, `httpx`, `testcontainers-python`, Locust                                       |
| **Infrastructure**       | Docker, Docker Compose (isolated `/opt/venv` container builds)                                             |

---

## Quick Start (Local Full-Stack Setup)

### Prerequisites

- Docker Desktop (with Docker Compose v2)
- Node.js 20+ (for the Next.js 16 frontend)

### 1. Boot, Migrate & Seed the Backend Stack

```bash
# Build and start PostgreSQL, Redis, RabbitMQ, FastAPI, and Celery (Worker + Beat)
docker compose up --build -d

# Apply all Alembic database migrations
docker compose exec backend uv run alembic upgrade head

# Seed Logeon Grand Arena (Bengaluru — 250 SVG-positioned seats in INR) & live flash-sale event
docker compose exec backend uv run python -m app.scripts.seed
```

### 2. Run the Next.js 16 Frontend

```bash
cd frontend

# Configure local backend API URLs
cat << 'EOF' > .env.local
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
NEXT_PUBLIC_BACKEND_ORIGIN=http://localhost:8000
EOF

npm install
npm run dev
```

Open **`http://localhost:3000`** and use the **Fan demo** / **Organizer demo** switcher in the top navbar to explore both the buyer flow (Waiting Room → 2-Tab Live SSE Arena → Perforated QR/PDF Passes) and the Organizer Command Center + Gate QR Verifier.

### 3. Run Automated Concurrency & Stress Tests

```bash
# Automated pytest race-condition, atomicity, SSE, Celery PDF/QR, and RBAC suite
docker compose exec backend uv run pytest -v

# 500-user single-seat flash-sale stress test (Locust headless)
docker compose exec backend uv run locust -f /loadtests/locustfile.py --headless -u 500 -r 100 -t 15s --host http://localhost:8000
```

### Local Endpoints & Seeded Demo Credentials

- **Web Application (Next.js 16):** `http://localhost:3000`
- **Interactive Swagger UI:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health`
- **RabbitMQ Management UI:** `http://localhost:15672` (`logeon` / `logeon_dev_password`)
- **Demo Customer:** `fan@logeon.dev` / `Customer123!`
- **Demo Organizer:** `organizer@logeon.dev` / `Organizer123!`
- **Seeded Concert Tiers (`Neon Horizon World Tour 2026`):**
  - Floor VIP: **₹4,999** (`499900` paise)
  - Lower Bowl (Standard): **₹2,499** (`249900` paise)
  - Upper Balcony: **₹1,299** (`129900` paise)

---

## Verified Concurrency & Integration Benchmarks (Milestones 2 & 3)

| Test Suite                        | Scenario                                                                                                                                         | Total Attempts | Winners (`201`) | Clean Conflicts (`409`) | Unexpected Errors | Verdict                         |
| :-------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- | :------------: | :-------------: | :---------------------: | :---------------: | :------------------------------ |
| **`pytest` Full Async Suite**     | 50-user seat race, multi-seat atomicity, HMAC/idempotency, ZSET waiting room, live SSE stream, Celery PDF/QR + gate replay guard, Organizer RBAC |      50+       |      **1**      |         **49**          |       **0**       | **7/7 PASSED (5.78s)**          |
| **Locust Flash-Sale Stress Test** | 500 concurrent users (100/s ramp) rushing 1 contested VIP seat                                                                                   |      738       |      **1**      |         **737**         |   **0 (0.00%)**   | **PASS — ZERO DOUBLE-BOOKINGS** |

> Single-node Docker throughput under 500-user saturation: **66.55 req/s** | Median latency: **3,200 ms** | **0.00%** failure rate.

---

## Milestone Roadmap & Engineering Progress

### [x] Milestone 1: Foundation & Infrastructure _(Completed & Verified)_

- 5-container Docker Compose stack (PostgreSQL 16, Redis 7, RabbitMQ, FastAPI, Celery) with health checks and isolated `/opt/venv` container environments.
- Strict ACID SQLAlchemy 2.0 schema (8 tables) with integer-paise INR pricing and async Alembic migrations (`1da1cadb4366_initial_schema`).
- Argon2id password hashing, JWT access/refresh token auth, and role-based access control (`CUSTOMER`, `ORGANIZER`, `ADMIN`).
- Idempotent seed script generating a 250-seat SVG stadium (`Logeon Grand Arena`, Bengaluru) and a live flash-sale concert event.

### [x] Milestone 2: Two-Phase Booking & Concurrency Engine _(Completed & Verified)_

- **Atomic Redis Lua Locking:** `acquire_seats.lua` (all-or-nothing multi-seat holds with 10-minute TTL) and `release_seats.lua` (owner-verified safe release).
- **Live Inventory & Caching:** Cache-aside event catalog endpoints (`cache:event:{id}`) and `GET /api/v1/events/{id}/seats` merging PostgreSQL `BOOKED` rows with batched Redis `MGET` holds.
- **ACID Finalization & Swappable Payments:** Added `held_seat_ids` (`b613a8942c41`), abstract `PaymentProvider` interface + `MockPaymentProvider` with HMAC-SHA256 signed webhooks finalizing bookings via sorted-ID `SELECT ... FOR UPDATE` locks.
- **Concurrency Proof:** Automated `pytest` race-condition suite (`3/3 passed in 4.08s`) + **500-user Locust single-seat stress test** (**738** attempts → **1** `201 Created`, **737** clean `409 Conflict`, **0** errors).

### [x] Milestone 3: Virtual Waiting Room, Live Streams & Async Workers _(Completed & Verified)_

- **Flash-Sale Queue:** Redis `ZSET` waiting room (`POST /queue/join`, `GET /queue/status`) with FIFO ranking (`ZRANK`), Celery Beat 5-second batch admission, and 15-minute `adm_` tokens.
- **Real-Time Seat Map Broadcasting:** Redis Pub/Sub connected to FastAPI SSE (`GET /events/{id}/stream`) and WebSockets (`WS /events/{id}/ws`) for live `HELD` / `AVAILABLE` / `BOOKED` deltas.
- **Async Fulfillment & Reconciliation:** RabbitMQ + Celery workers generating `LGN-` ticket codes, HMAC-SHA256 QR payloads, ReportLab A5 PDF passes (`GET /tickets/{id}/pdf`), and a 60-second Beat job expiring stale `PENDING` holds.
- **Gate Scanner & Organizer Analytics:** RBAC-protected `POST /tickets/verify` (stateless HMAC check + `SELECT ... FOR UPDATE` single-use replay guard) and `GET /organizer/events/{id}/metrics` (live INR revenue, tier occupancy, queue depth).

### [x] Milestone 4: Polished Next.js 16 Frontend _(Completed & Verified)_

- **Acoustic-Dark Design System & Box Office (`/`):** Bespoke 3-step dark elevation ladder (`#0B0E14` → `#131823` → `#1C2333`), `1px` hairlines, `Instrument Sans` / `Instrument Serif` / `Geist` / `JetBrains Mono` (`tabular-nums`) typography, editorial concert poster plates, live seat-availability bars, and a 1-click **Fan / Organizer** demo role switcher alongside full Login/Register auth.
- **Flash-Sale Virtual Waiting Room (`/events/[id]/queue`):** Live FIFO queue rank (`ZRANK`), queue depth, ETA, progress bar, and automatic redirect into the arena upon Celery Beat admission.
- **Architectural 250-Seat Live SVG Arena & Checkout (`/events/[id]`):** Zoomable SVG stadium rendered from PostgreSQL `(x_coord, y_coord)` coordinates beneath a curved proscenium stage canopy and tier zone bands (`Floor VIP`, `Lower Bowl`, `Upper Balcony`), live SSE synchronization across open browser tabs with seat change-ring flashes, a server-synced 10-minute `MM:SS` hold countdown, and one-click HMAC-signed mock payment confirmation.
- **Perforated Digital Passes & Organizer Command Center (`/bookings/[id]`, `/passes`, `/organizer`):** 1-per-seat perforated ticket stubs with punch notches, collapsible HMAC-SHA256 proof, Bearer-authenticated ReportLab PDF downloads, a persistent **My passes** wallet, 5-second live INR revenue & tier occupancy telemetry, manual batch admit, and an interactive Gate QR Verifier validating `200 OK`, `409 Replay`, and `401 Forged` responses.

### [ ] Milestone 5: Production Polish, Observability & Portfolio Wrap-Up _(Up Next)_

- Authenticated backend order history (`GET /api/v1/bookings/me`) replacing local-only pass storage, floating toast notifications, and one-command Dockerized frontend (`frontend/Dockerfile`).
- Structured JSON logging (`structlog`), GitHub Actions CI pipeline (Ruff, Mypy, `pytest` against live service containers, and Next.js production build), and final end-to-end Locust flash-sale benchmarks with UI screenshots/GIFs ready for **Project 3 (Trapeza)** payment integration.

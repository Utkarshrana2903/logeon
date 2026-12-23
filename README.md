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

**Logeon** _(from ancient Greek **logeion** — λογεῖον, the raised wooden or stone stage in classical Greek theaters)_ is a production-grade, full-stack cinema & live-event ticketing platform engineered to solve one of the hardest problems in backend systems: **extreme write contention on finite, indivisible inventory**.

When a blockbuster IMAX premiere or stadium tour opens at 10:00 AM, thousands of fans contend for the exact same seats within the same millisecond. Standard CRUD architectures fail catastrophically under this workload—causing **double-bookings (lost updates)**, **database connection-pool exhaustion**, **deadlocks on multi-seat orders**, and **orphaned seats stuck in limbo** when buyers abandon checkout.

Logeon is architected from first principles to guarantee **zero double-bookings**, **atomic hold contention handling**, **fair backpressure during traffic spikes**, and **non-blocking post-purchase fulfillment**—paired with a bespoke **dark-cinema Next.js 16 frontend** featuring 4 distinct multiplex auditoriums, an interactive 3D "View From Seat" perspective engine, HMAC-signed Collector's Passes, and an optical webcam gate scanner.

> **Part of a 3-Project Classical Greek Backend Engineering Ecosystem**
>
> 1. **Logeon** _(The Stage — Event Ticketing)_: Concurrency control, distributed Redis Lua locking, strict ACID row locks, flash-sale backpressure, and async worker pipelines.
> 2. **Dromos** _(The Course — Hyperlocal Delivery)_: Horizontally scaled WebSockets, Redis Geospatial rider dispatch, and event-driven state machines.
> 3. **Trapeza** _(The Banker's Table — Mini-Stripe Payment Gateway)_: Multi-tenant B2B payment infrastructure with an immutable double-entry ledger, idempotent charges, rate limiting, and signed webhooks.
>
> Logeon isolates all payment logic behind a swappable `PaymentProvider` interface—running standalone today with a signed mock adapter, and plugging directly into **Trapeza** later with zero changes to the seat-booking engine.

---

## Platform Showcase

### 1. Theatrical Spotlight Stage & Full-Bleed Box Office

<p align="center">
  <img src="docs/assets/screenshots/01-spotlight-hero.png" width="800" alt="Logeon full-bleed 3D Spotlight Hero with Ambilight glow, floating poster deck, and glass reel dock" />
</p>

The landing stage replaces generic boxed carousels with a full-bleed **3D theatrical viewport**. An Ambilight-style blurred color-bleed sits behind an upper-third-framed widescreen backdrop (`object-[center_20%]`) with seamless layered cross-dissolves, cursor-driven parallax depth, and a floating 3D Collector's Poster deck. Catalog data is hydrated from live **TMDB Now Playing** metadata synced across **4 Bengaluru multiplex halls** and the **Logeon Grand Arena**, served through Redis cache-aside keys (`cache:event*`) with automatic silent JWT refresh (`POST /api/v1/auth/refresh`) on the client.

---

### 2. Expanding Cinema Curtain Lobby & Multi-Hall Playbill

<p align="center">
  <img src="docs/assets/screenshots/02-cinema-curtain-lobby.png" width="800" alt="Interactive Cinema Curtain lobby showing live showtimes across four multiplex halls" />
</p>

Instead of a repetitive card grid, the box-office lobby defaults to an **Expanding Cinema Curtain**—borderless backlit vertical panels lit by overhead amber spotlights. Hovering or selecting a title parts the curtain with Framer Motion spring physics to reveal widescreen artwork and direct showtime stubs across **Logeon PVR IMAX**, **INOX Megaplex (Dolby Atmos)**, **Cinepolis 4DX**, and **Logeon Insignia (Director's Cut)**. A 1-click toggle flips the entire lobby into the **Grand Marquee Playbill** ledger for scanning every hall's schedule side-by-side.

---

### 3. Full-Screen Title Page, TMDB Cast Rail & 7-Day Advance Window

<p align="center">
  <img src="docs/assets/screenshots/03-title-details-cast.png" width="800" alt="Full-screen movie details page with TMDB cast portrait rail and 7-day IST booking window" />
</p>

Clicking any title opens a dedicated `/title/[id]` screening page backed by a single aggregated endpoint (`GET /api/v1/titles/{event_id}`). Cast portraits, character billing, director/screenplay credits, certification (`UA 13+`), runtime, and taglines are fetched from TMDB and cached in Redis for 6 hours, while PostgreSQL computes live open-seat counts and starting INR fares per showtime in one SQL `GROUP BY` pass. Bookings are strictly scoped to a **7-day IST advance window** with hall, format, and time-of-day filters.

---

### 4. 3D Raked Auditorium Seat Map & Live SSE Checkout Folio

<p align="center">
  <img src="docs/assets/screenshots/04-seatmap-3d-raked.png" width="800" alt="3D raked cinema seat map with live SSE updates and booking folio side panel" />
</p>

Every auditorium renders dynamically from PostgreSQL `(x_coord, y_coord)` seat coordinates—automatically adapting aisle walkways, curved screens, and custom section pricing across all 4 cinema halls (`56`, `80`, `108`, `120` seats) and the `250`-seat arena. Users can toggle between **3D Raked** stadium perspective and **2D Flat** mode. Seat status deltas (`AVAILABLE`, `HELD`, `BOOKED`) fan out in real time via **Redis Pub/Sub → FastAPI SSE**, flashing changed seats across open browser tabs while the right-hand booking folio shows itemized INR paise totals, a 1-click **Best 2** centered seat picker, and a server-synced 10-minute Redis Lua hold timer.

---

### 5. Interactive 3D First-Person "View From Seat" POV

<p align="center">
  <img src="docs/assets/screenshots/05-seat-pov-3d-modal.png" width="800" alt="First-person 3D POV from a center auditorium seat with sightline score metrics" />
</p>

Clicking any seat (or launching **3D View**) computes real sightline geometry from that seat's normalized auditorium coordinates—calculating off-axis viewing angle, horizontal screen field-of-view, stadium elevation gaze, and an overall **Sightline Score (/100)**. The 3D camera rig renders the curved projection screen (or proscenium concert stage), receding acoustic side walls with amber sconces, glowing aisle step-lights, and foreground seat-row silhouettes. Buyers can move their cursor to look around, step **`Left / Right / Closer / Back`** seat-to-seat, and select seats directly from inside the 3D view.

---

### 6. Collector's Digital Pass Deck & Cryptographic Proof

<p align="center">
  <img src="docs/assets/screenshots/06-collectors-pass-web.png" width="800" alt="Collector's digital ticket pass with perforated HMAC QR stub and order receipt" />
</p>

Once payment finalizes via an HMAC-verified webhook and sorted-ID `SELECT ... FOR UPDATE` row locks, Logeon issues **1-per-seat digital passes** (`LGN-` codes) displayed in a tactile **Collector's Pass Deck**. Each stub features subtle cursor-driven 3D gold-foil tilt, perforated tear notches, a viewfinder-framed QR code, and an expandable **HMAC-SHA256 cryptographic signature** computed over `(ticket_id, event_id, event_seat_id)`. Multi-seat orders support keyboard-navigable Deck switching (`← / →`), a **Show All** toggle, and one-click bulk PDF export.

---

### 7. ReportLab A5 Dark Obsidian PDF Ticket Pass

<p align="center">
  <img src="docs/assets/screenshots/07-ticket-pdf-pass.png" width="460" alt="ReportLab A5 dark obsidian PDF ticket pass with embedded poster and QR code" />
</p>

Post-purchase fulfillment is decoupled from the HTTP checkout path via **RabbitMQ + Celery workers** (`acks_late=True`), with on-demand rendering fallback on `GET /api/v1/tickets/{id}/pdf`. ReportLab assembles a print-ready **A5 dark obsidian & amber Collector's Pass** embedding the film's poster art, IST showtime, pass holder name, 4-column seat telemetry box, die-cut perforation notches, viewfinder-framed high-contrast QR code, and HMAC verification digest.

---

### 8. Organizer Command Center, Hall Sales Board & Optical Gate Scanner

<p align="center">
  <img src="docs/assets/screenshots/08-organizer-command-center.png" width="800" alt="Organizer command center showing multiplex hall revenue board, schedule matrix, and HMAC gate verifier" />
</p>

Restricted by JWT RBAC (`ORGANIZER` / `ADMIN` only—customers receive `403 Forbidden`, with discreet staff access via `Ctrl + Shift + O` or `/organizer`), the Command Center aggregates live gross revenue, occupancy, Redis `hold:*` counts, and gate check-ins across every cinema hall via `GET /api/v1/organizer/overview`. Staff can drill into any auditorium through the hairline **Schedule Matrix Ledger**, trigger manual **Redis ZSET waiting-room batch admissions**, sync live TMDB catalogs, and verify passes via webcam, image upload, or raw JSON—testing stateless **HMAC forgery rejection (`401`)** and atomic **`FOR UPDATE` replay blocking (`409`)**.

---

## Systems Architecture

```text
                              ┌──────────────────────────────────────────────┐
                              │       Next.js 16 Frontend (App Router)       │
                              │ Box Office • 3D Seat POV • Passes • Scanner  │
                              └─────────────────────┬────────────────────────┘
                                                    │ REST + SSE / WebSocket
                                                    ▼
                              ┌──────────────────────────────────────────────┐
                              │          FastAPI Async ASGI Server           │
                              │  Argon2id + Rotating JWT RBAC • Pydantic v2  │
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
                    │ • TMDB/API Cache │   │ • UNIQUE Seat │    │ • Emails     │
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
| `venues`        | Multiplex cinema halls & arena layouts (`JSONB`, `venue_type`)               | Indexed by `organizer_id`                                   |
| `seats`         | Physical seats with SVG `(x, y)` coordinates, section & tier                 | `UNIQUE(venue_id, section, row_label, seat_number)`         |
| `events`        | Showtimes, TMDB media metadata, `currency` (`INR`), flash-sale flag          | Composite `INDEX(status, starts_at)`                        |
| `event_seats`   | Per-event seat inventory, price in paise, status                             | `UNIQUE(event_id, seat_id)`, `INDEX(event_id, status)`      |
| `bookings`      | Reservation lifecycle (`PENDING` → `CONFIRMED` / `EXPIRED`), `held_seat_ids` | `UNIQUE(idempotency_key)`, `INDEX(status, expires_at)`      |
| `booking_items` | Finalized seat ownership rows                                                | **`UNIQUE(event_seat_id)`** _(hard double-booking barrier)_ |
| `tickets`       | Issued passes, HMAC signatures, gate check-in timestamp                      | `UNIQUE(booking_item_id)`, `UNIQUE(ticket_code)`            |

---

## Multiplex Venues & Seeded Inventory

| Venue                                | Type & Geometry                 | Capacity | Format        | Price Range (INR) |
| :----------------------------------- | :------------------------------ | :------: | :------------ | :---------------- |
| **Logeon PVR IMAX — Audi 1**         | 8×15 Cinema, dual aisles        |   120    | IMAX 2D       | ₹299 – ₹899       |
| **INOX Megaplex — Dolby Atmos**      | 9×12 Cinema, grand center aisle |   108    | Dolby Atmos   | ₹260 – ₹790       |
| **Cinepolis 4DX — Screen 4**         | 8×10 Cinema, 3-4-3 motion pods  |    80    | 4DX Motion    | ₹399 – ₹949       |
| **Logeon Insignia — Director's Cut** | 7×8 Boutique, 2-4-2 pods        |    56    | Luxe Laser 4K | ₹650 – ₹1,399     |
| **Logeon Grand Arena**               | Proscenium Stadium (3 tiers)    |   250    | Live Arena    | ₹1,299 – ₹4,999   |

---

## Tech Stack

| Layer                    | Technologies                                                                                                              |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| **Backend API**          | Python 3.12, FastAPI (Async ASGI), Uvicorn, Pydantic v2, `structlog`, `uv`, Ruff, Mypy                                    |
| **Primary Database**     | PostgreSQL 16 + `asyncpg`, SQLAlchemy 2.0 (Async), Alembic                                                                |
| **Locks, Queue & Cache** | Redis 7 (`redis.asyncio`) + Atomic Lua Scripts + Redis Pub/Sub                                                            |
| **Messaging & Workers**  | RabbitMQ 3.13 + Celery (Workers + Beat) + ReportLab (A5 Dark Collector's Pass PDF)                                        |
| **Security**             | Argon2id (`argon2-cffi`), PyJWT (Access + Rotating Refresh tokens), HMAC-SHA256                                           |
| **Frontend**             | Next.js 16 (App Router), TypeScript, Tailwind CSS, Framer Motion, TanStack Query, Zustand, `lucide-react`, `qrcode.react` |
| **Testing & Load**       | `pytest`, `pytest-asyncio`, `httpx`, `testcontainers-python`, Locust                                                      |
| **Infrastructure & CI**  | Docker, 6-Service Docker Compose (isolated `/opt/venv` + containerized Next.js), GitHub Actions CI                        |

---

## Quick Start (One-Command Full-Stack Docker Setup)

### Prerequisites

- Docker Desktop (with Docker Compose v2)

### 1. Boot, Migrate, Seed & Sync Live Catalog

```bash
# Build and start PostgreSQL, Redis, RabbitMQ, FastAPI, Celery (Worker + Beat), and Next.js 16
docker compose up --build -d

# Apply all Alembic database migrations
docker compose exec backend uv run alembic upgrade head

# Seed Logeon Grand Arena (250 seats) + default user & organizer accounts
docker compose exec backend uv run python -m app.scripts.seed

# Sync live TMDB movies across all 4 multiplex cinema halls (7-day IST schedule)
docker compose exec backend uv run python -m app.services.catalog_sync
```

Open **`http://localhost:3000`** to browse the box office, register an account (or sign in with the seeded accounts below), and test the complete seat-booking and ticket-verification flow.

### 2. Run Automated Concurrency & Stress Tests

```bash
# Backend lint & static checks
docker compose exec backend uv run ruff check app tests

# Automated pytest race-condition, atomicity, SSE, Celery PDF/QR, and RBAC suite
docker compose exec backend uv run pytest -v

# 500-user single-seat flash-sale stress test (Locust headless)
docker compose exec backend uv run locust -f /loadtests/locustfile.py --headless -u 500 -r 100 -t 15s --host http://localhost:8000
```

### Local Endpoints & Seeded Credentials

- **Web Application (Next.js 16):** `http://localhost:3000`
- **Profile & My Passes Hub:** `http://localhost:3000/profile`
- **Organizer Command Center:** `http://localhost:3000/organizer` _(or press `Ctrl + Shift + O`)_
- **Interactive Swagger UI:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health`
- **RabbitMQ Management UI:** `http://localhost:15672` (`logeon` / `logeon_dev_password`)
- **Seeded Customer Account:** `fan@logeon.dev` / `Customer123!`
- **Seeded Organizer Account:** `organizer@logeon.dev` / `Organizer123!`

---

## Verified Concurrency & Integration Benchmarks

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
- **Concurrency Proof:** Automated `pytest` race-condition suite + **500-user Locust single-seat stress test** (**738** attempts → **1** `201 Created`, **737** clean `409 Conflict`, **0** errors).

### [x] Milestone 3: Virtual Waiting Room, Live Streams & Async Workers _(Completed & Verified)_

- **Flash-Sale Queue:** Redis `ZSET` waiting room (`POST /queue/join`, `GET /queue/status`) with FIFO ranking (`ZRANK`), Celery Beat 5-second batch admission, and 15-minute `adm_` tokens.
- **Real-Time Seat Map Broadcasting:** Redis Pub/Sub connected to FastAPI SSE (`GET /events/{id}/stream`) and WebSockets (`WS /events/{id}/ws`) for live `HELD` / `AVAILABLE` / `BOOKED` deltas.
- **Async Fulfillment & Reconciliation:** RabbitMQ + Celery workers generating `LGN-` ticket codes, HMAC-SHA256 QR payloads, ReportLab A5 PDF passes (`GET /tickets/{id}/pdf`), and a 60-second Beat job expiring stale `PENDING` holds.
- **Gate Scanner & Organizer Analytics:** RBAC-protected `POST /tickets/verify` (stateless HMAC check + `SELECT ... FOR UPDATE` single-use replay guard) and `GET /organizer/events/{id}/metrics` (live INR revenue, tier occupancy, queue depth).

### [x] Milestone 4: Dark-Cinema Next.js 16 Frontend & 3D Seat POV _(Completed & Verified)_

- **Theatrical Box Office (`/`):** Full-bleed 3D `SpotlightHero` with Ambilight glow and floating Collector's Poster deck, plus a toggleable **Expanding Cinema Curtain** and **Grand Marquee Playbill** lobby across 4 multiplex halls.
- **Full-Screen Title Page (`/title/[id]`):** Redis-cached TMDB cast portraits, director/writer credits, runtime, certification, and a 7-day IST advance booking ledger.
- **3D Raked Seat Map & First-Person POV (`/events/[id]`):** Contoured 3D chairs, 2D/3D raked floor toggle, live SSE seat ripples, interactive cursor-driven **3D View From Seat** with sightline scoring and seat-to-seat stepping, and an itemized booking folio.
- **Collector's Pass Deck & Profile Hub (`/bookings/[id]`, `/profile`):** 3D gold-foil ticket stubs with perforated notches, bulk PDF download, username navbar dropdown, silent JWT refresh on `401`, and discreet staff RBAC access (`Ctrl + Shift + O`).

### [x] Milestone 5: Production Polish, Observability & CI/CD _(Completed & Verified)_

- **Multiplex Hall Command Center (`/organizer`):** Live SQL + Redis hall-by-hall revenue rollup (`GET /api/v1/organizer/overview`), hairline Schedule Matrix Ledger, webcam/file/JSON optical QR gate verifier, and live session scan log.
- **Dark ReportLab A5 Collector's PDF:** Rebuilt PDF pass renderer with obsidian & amber styling, embedded TMDB posters, IST showtimes, perforated notches, and on-demand rendering fallback.
- **Observability & DevOps:** Structured JSON logging (`structlog`) with `X-Request-ID` tracing, 6-container Docker Compose stack (`frontend/Dockerfile`), and GitHub Actions CI pipeline running `ruff`, `mypy`, `pytest`, and production `next build`—ready for **Project 3 (Trapeza)** payment integration.

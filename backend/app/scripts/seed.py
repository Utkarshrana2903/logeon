import asyncio
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.entities import Event, EventSeat, Seat, User, Venue
from app.models.enums import EventSeatStatus, EventStatus, SeatTier, UserRole


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        # 1. Demo Organizer & Customer (idempotent check)
        existing_org = await db.execute(
            select(User).where(User.email == "organizer@logeon.dev")
        )
        organizer = existing_org.scalar_one_or_none()
        if organizer is None:
            organizer = User(
                email="organizer@logeon.dev",
                full_name="Logeon Live Productions",
                password_hash=hash_password("Organizer123!"),
                role=UserRole.ORGANIZER,
            )
            db.add(organizer)

        existing_cust = await db.execute(
            select(User).where(User.email == "fan@logeon.dev")
        )
        if existing_cust.scalar_one_or_none() is None:
            db.add(
                User(
                    email="fan@logeon.dev",
                    full_name="Alex Mercer",
                    password_hash=hash_password("Customer123!"),
                    role=UserRole.CUSTOMER,
                )
            )
        await db.flush()

        # 2. Check if demo venue already exists
        existing_venue = await db.execute(
            select(Venue).where(Venue.name == "Logeon Grand Arena")
        )
        if existing_venue.scalar_one_or_none() is not None:
            print("Seed data already exists. Skipping.")
            return

        # 3. Create 250-seat stadium venue (10 rows x 25 seats)
        venue = Venue(
            organizer_id=organizer.id,
            name="Logeon Grand Arena",
            city="Bengaluru",
            svg_layout_config={"width": 1000, "height": 620, "stage": {"x": 300, "y": 20, "w": 400, "h": 60}},
            total_capacity=250,
        )
        db.add(venue)
        await db.flush()

        seats: list[Seat] = []
        row_labels = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]
        for row_idx, row_label in enumerate(row_labels):
            if row_idx < 3:
                section, tier = "Floor VIP", SeatTier.VIP
            elif row_idx < 7:
                section, tier = "Lower Bowl", SeatTier.STANDARD
            else:
                section, tier = "Upper Balcony", SeatTier.BALCONY

            for seat_num in range(1, 26):
                seats.append(
                    Seat(
                        venue_id=venue.id,
                        section=section,
                        row_label=row_label,
                        seat_number=seat_num,
                        tier=tier,
                        x_coord=120.0 + (seat_num - 1) * 32.0,
                        y_coord=130.0 + row_idx * 44.0,
                    )
                )

        db.add_all(seats)
        await db.flush()

        # 4. Create live Flash-Sale Event + EventSeat inventory (prices in paise: 1 INR = 100 paise)
        now = datetime.now(UTC)
        event = Event(
            venue_id=venue.id,
            organizer_id=organizer.id,
            title="Neon Horizon World Tour 2026",
            description="High-concurrency flash-sale concert drop at Logeon Grand Arena.",
            currency="INR",
            starts_at=now + timedelta(days=30),
            sale_starts_at=now - timedelta(minutes=5),
            status=EventStatus.FLASH_SALE,
            queue_enabled=True,
        )
        db.add(event)
        await db.flush()

        tier_prices = {
            SeatTier.VIP: 499900,       # ₹4,999.00
            SeatTier.STANDARD: 249900,  # ₹2,499.00
            SeatTier.BALCONY: 129900,   # ₹1,299.00
        }

        event_seats = [
            EventSeat(
                event_id=event.id,
                seat_id=seat.id,
                price_minor=tier_prices[seat.tier],
                status=EventSeatStatus.AVAILABLE,
            )
            for seat in seats
        ]
        db.add_all(event_seats)
        await db.commit()

        print(f"Seeded venue '{venue.name}' with {len(seats)} seats and event '{event.title}'.")
        print("Demo Organizer: organizer@logeon.dev / Organizer123!")
        print("Demo Customer:  fan@logeon.dev / Customer123!")


if __name__ == "__main__":
    asyncio.run(seed())
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.auth import router as auth_router
from app.api.v1.bookings import router as bookings_router
from app.api.v1.events import router as events_router
from app.api.v1.organizer import router as organizer_router
from app.api.v1.queue import router as queue_router
from app.api.v1.stream import router as stream_router
from app.api.v1.tickets import router as tickets_router
from app.api.v1.title_details import router as title_details_router
from app.core.config import settings
from app.core.logging import RequestContextMiddleware, configure_logging
from app.core.redis import close_redis, init_redis

configure_logging(log_level=getattr(settings, "log_level", "INFO"), json_logs=True)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    await init_redis()
    yield
    await close_redis()


app = FastAPI(
    title=f"{settings.app_name} API",
    version="1.0.0",
    description="High-Concurrency Event Ticketing & Flash-Sale Platform",
    lifespan=lifespan,
)

app.add_middleware(RequestContextMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"],
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(events_router, prefix="/api/v1")
app.include_router(bookings_router, prefix="/api/v1")
app.include_router(queue_router, prefix="/api/v1")
app.include_router(stream_router, prefix="/api/v1")
app.include_router(tickets_router, prefix="/api/v1")
app.include_router(organizer_router, prefix="/api/v1")
app.include_router(title_details_router, prefix="/api/v1")


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": settings.app_name}
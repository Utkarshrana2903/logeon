import asyncio
import json
from collections.abc import AsyncGenerator
from uuid import UUID

from fastapi import APIRouter, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from app.core.redis import get_redis

router = APIRouter(tags=["Real-Time Seat Streams"])


@router.get("/events/{event_id}/stream")
async def stream_event_seats_sse(event_id: UUID, request: Request) -> StreamingResponse:
    """Server-Sent Events (SSE) stream of live HELD / AVAILABLE / BOOKED seat deltas."""

    async def event_generator() -> AsyncGenerator[str, None]:
        redis = get_redis()
        pubsub = redis.pubsub()
        channel = f"channel:event:{event_id}:seats"
        await pubsub.subscribe(channel)
        try:
            # Initial connection handshake event
            yield f"event: connected\ndata: {json.dumps({'event_id': str(event_id)})}\n\n"

            while True:
                if await request.is_disconnected():
                    break
                message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                if message is not None and message.get("type") == "message":
                    yield f"event: seat_update\ndata: {message['data']}\n\n"
                else:
                    # Heartbeat comment keeps proxies & browsers alive
                    yield ": keep-alive\n\n"
                    await asyncio.sleep(0.5)
        finally:
            await pubsub.unsubscribe(channel)
            await pubsub.aclose()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.websocket("/events/{event_id}/ws")
async def stream_event_seats_ws(event_id: UUID, websocket: WebSocket) -> None:
    """WebSocket stream of live HELD / AVAILABLE / BOOKED seat deltas."""
    await websocket.accept()
    redis = get_redis()
    pubsub = redis.pubsub()
    channel = f"channel:event:{event_id}:seats"
    await pubsub.subscribe(channel)

    try:
        await websocket.send_json({"type": "connected", "event_id": str(event_id)})
        while True:
            message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if message is not None and message.get("type") == "message":
                await websocket.send_text(str(message["data"]))
            else:
                await asyncio.sleep(0.25)
    except WebSocketDisconnect:
        pass
    finally:
        await pubsub.unsubscribe(channel)
        await pubsub.aclose()
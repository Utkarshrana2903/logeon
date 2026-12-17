import time
import uuid
from uuid import UUID

from redis.asyncio import Redis

ADMISSION_TTL_SECONDS = 900  # 15 minutes to select seats & start checkout
DEFAULT_BATCH_SIZE = 25
ADMISSION_INTERVAL_SECONDS = 5


def queue_key(event_id: UUID | str) -> str:
    return f"queue:{event_id}"


def admitted_key(event_id: UUID | str, user_id: UUID | str) -> str:
    return f"admitted:{event_id}:{user_id}"


def active_queues_key() -> str:
    return "active_queues"


def _estimate_wait(position_1_indexed: int) -> int:
    batches_ahead = (position_1_indexed - 1) // DEFAULT_BATCH_SIZE
    return (batches_ahead + 1) * ADMISSION_INTERVAL_SECONDS


async def join_waiting_room(
    redis: Redis,
    event_id: UUID,
    user_id: UUID,
) -> dict[str, object]:
    # Already admitted? Return existing admission token immediately
    existing_token = await redis.get(admitted_key(event_id, user_id))
    q_key = queue_key(event_id)
    q_size = int(await redis.zcard(q_key))

    if existing_token is not None:
        return {
            "event_id": event_id,
            "status": "ADMITTED",
            "position": 0,
            "queue_size": q_size,
            "estimated_wait_seconds": 0,
            "admission_token": existing_token,
        }

    # Add to ZSET with current epoch_ms score (NX preserves original FIFO position on retry)
    now_ms = int(time.time() * 1000)
    await redis.zadd(q_key, {str(user_id): now_ms}, nx=True)
    await redis.sadd(active_queues_key(), str(event_id))

    rank = await redis.zrank(q_key, str(user_id))
    q_size = int(await redis.zcard(q_key))
    position = (int(rank) + 1) if rank is not None else q_size

    return {
        "event_id": event_id,
        "status": "WAITING",
        "position": position,
        "queue_size": q_size,
        "estimated_wait_seconds": _estimate_wait(position),
        "admission_token": None,
    }


async def get_waiting_room_status(
    redis: Redis,
    event_id: UUID,
    user_id: UUID,
) -> dict[str, object]:
    q_key = queue_key(event_id)
    q_size = int(await redis.zcard(q_key))

    existing_token = await redis.get(admitted_key(event_id, user_id))
    if existing_token is not None:
        return {
            "event_id": event_id,
            "status": "ADMITTED",
            "position": 0,
            "queue_size": q_size,
            "estimated_wait_seconds": 0,
            "admission_token": existing_token,
        }

    rank = await redis.zrank(q_key, str(user_id))
    if rank is None:
        return {
            "event_id": event_id,
            "status": "NOT_IN_QUEUE",
            "position": None,
            "queue_size": q_size,
            "estimated_wait_seconds": 0,
            "admission_token": None,
        }

    position = int(rank) + 1
    return {
        "event_id": event_id,
        "status": "WAITING",
        "position": position,
        "queue_size": q_size,
        "estimated_wait_seconds": _estimate_wait(position),
        "admission_token": None,
    }


async def admit_next_batch(
    redis: Redis,
    event_id: UUID | str,
    batch_size: int = DEFAULT_BATCH_SIZE,
) -> tuple[int, int]:
    """Pops the oldest `batch_size` users from ZSET queue:{event_id} and grants admission tokens."""
    q_key = queue_key(event_id)
    popped = await redis.zpopmin(q_key, count=batch_size)
    admitted_count = 0

    if popped:
        pipe = redis.pipeline()
        for user_id_str, _score in popped:
            token = f"adm_{uuid.uuid4().hex}"
            pipe.set(admitted_key(event_id, user_id_str), token, ex=ADMISSION_TTL_SECONDS)
            admitted_count += 1
        await pipe.execute()

    remaining = int(await redis.zcard(q_key))
    if remaining == 0:
        await redis.srem(active_queues_key(), str(event_id))

    return admitted_count, remaining


async def is_user_admitted(redis: Redis, event_id: UUID, user_id: UUID) -> bool:
    return (await redis.get(admitted_key(event_id, user_id))) is not None
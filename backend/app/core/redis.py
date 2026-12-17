from pathlib import Path

from redis.asyncio import Redis
from redis.commands.core import AsyncScript

from app.core.config import settings

LUA_DIR = Path(__file__).resolve().parent.parent / "lua"

_redis_client: Redis | None = None
_acquire_seats_script: AsyncScript | None = None
_release_seats_script: AsyncScript | None = None


async def init_redis() -> None:
    global _redis_client, _acquire_seats_script, _release_seats_script
    _redis_client = Redis.from_url(
        settings.redis_url,
        encoding="utf-8",
        decode_responses=True,
        max_connections=50,
    )
    _acquire_seats_script = _redis_client.register_script(
        (LUA_DIR / "acquire_seats.lua").read_text(encoding="utf-8")
    )
    _release_seats_script = _redis_client.register_script(
        (LUA_DIR / "release_seats.lua").read_text(encoding="utf-8")
    )


async def close_redis() -> None:
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


def get_redis() -> Redis:
    if _redis_client is None:
        raise RuntimeError("Redis client is not initialized")
    return _redis_client


def get_acquire_seats_script() -> AsyncScript:
    if _acquire_seats_script is None:
        raise RuntimeError("acquire_seats Lua script is not initialized")
    return _acquire_seats_script


def get_release_seats_script() -> AsyncScript:
    if _release_seats_script is None:
        raise RuntimeError("release_seats Lua script is not initialized")
    return _release_seats_script
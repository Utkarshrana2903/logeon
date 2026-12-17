from uuid import UUID

from pydantic import BaseModel


class QueueJoinResponse(BaseModel):
    event_id: UUID
    status: str  # "WAITING" | "ADMITTED"
    position: int | None = None
    queue_size: int
    estimated_wait_seconds: int
    admission_token: str | None = None


class QueueStatusResponse(BaseModel):
    event_id: UUID
    status: str  # "NOT_IN_QUEUE" | "WAITING" | "ADMITTED"
    position: int | None = None
    queue_size: int
    estimated_wait_seconds: int
    admission_token: str | None = None


class QueueAdmitResponse(BaseModel):
    event_id: UUID
    admitted_count: int
    remaining_in_queue: int
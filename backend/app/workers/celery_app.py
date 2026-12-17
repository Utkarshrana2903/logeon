from celery import Celery

from app.core.config import settings

celery_app = Celery(
    "logeon",
    broker=settings.rabbitmq_url,
    backend=settings.redis_url,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    beat_schedule={
        "admit-waiting-room-every-5s": {
            "task": "app.workers.tasks.admit_waiting_room_batches",
            "schedule": 5.0,
        },
        "reconcile-expired-bookings-every-60s": {
            "task": "app.workers.tasks.reconcile_expired_bookings",
            "schedule": 60.0,
        },
    },
)
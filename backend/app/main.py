"""FastAPI application entry point."""

import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import timezone

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI

from app.config import settings
from app.jobs import run_daily_notification_batch
from app.routers import auth, households, rooms, tasks
from app.routers import push as push_api
from app.routers import settings as settings_api

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Sync job function: AsyncIOScheduler runs it on its thread-pool executor.
    scheduler = AsyncIOScheduler(eventloop=asyncio.get_running_loop(), timezone=timezone.utc)
    scheduler.add_job(
        run_daily_notification_batch,
        trigger="interval",
        seconds=60,
        id="daily_notification_batch",
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    try:
        yield
    finally:
        scheduler.shutdown(wait=False)


app = FastAPI(title="Home Routine", lifespan=lifespan)

app.include_router(auth.router)
app.include_router(households.router)
app.include_router(rooms.router)
app.include_router(tasks.router)
app.include_router(push_api.router)
app.include_router(settings_api.router)


@app.get("/api/config")
def read_config():
    return {"vapid_public_key": settings.vapid_public_key, "app_name": "Home Routine"}

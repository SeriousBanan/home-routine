"""Daily due-task notification batch, run by the APScheduler interval job."""

from __future__ import annotations

import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import and_, or_, select

from app.config import settings
from app.db import SessionLocal
from app.models import Household, Membership, NotificationPrefs, Room, Task, User
from app.push import send_push
from app.scheduling import compute_due, compute_status

log = logging.getLogger(__name__)


def _due_tasks_for_user(
    session, user_id: int, now: datetime, tz: ZoneInfo
) -> list[tuple[str, Task]]:
    """Due active tasks (unassigned + assigned to this user) across all households."""
    rows = session.execute(
        select(Task, Household.name)
        .join(Room, Room.id == Task.room_id)
        .join(Household, Household.id == Room.household_id)
        .join(
            Membership,
            and_(
                Membership.household_id == Room.household_id,
                Membership.user_id == user_id,
            ),
        )
        .where(Task.active.is_(True), or_(Task.assigned_to.is_(None), Task.assigned_to == user_id))
    ).all()
    due: list[tuple[str, Task]] = []
    for task, household_name in rows:
        due_at = compute_due(
            task.last_completed_at, task.created_at, task.period_days, task.postponed_until
        )
        status, _ = compute_status(due_at, now, tz)
        if status == "due":
            due.append((household_name, task))
    return due


def _notify_user(session, user_id: int, prefs: NotificationPrefs, today, now: datetime, tz: ZoneInfo) -> None:
    # Mark first so the user is never notified twice, even if push fails below.
    prefs.last_notified_date = today
    session.commit()

    due = _due_tasks_for_user(session, user_id, now, tz)
    names_by_household: dict[str, list[str]] = {}
    counts: dict[str, int] = {}
    for household_name, task in due:
        names_by_household.setdefault(household_name, []).append(task.name)
        counts[household_name] = counts.get(household_name, 0) + 1
    for household_name, names in names_by_household.items():
        log.info(
            "Daily batch: notifying user %s about %d due task(s) in %r",
            user_id,
            counts[household_name],
            household_name,
        )
        send_push(
            session,
            user_id,
            {
                "type": "daily",
                "count": counts[household_name],
                "tasks": names[:5],
                "household_name": household_name,
            },
        )


def run_daily_notification_batch() -> None:
    tz = ZoneInfo(settings.app_timezone)
    now = datetime.now(tz)
    today = now.date()
    with SessionLocal() as session:
        users = session.execute(
            select(User.id, NotificationPrefs)
            .join(NotificationPrefs, NotificationPrefs.user_id == User.id)
            .where(
                NotificationPrefs.push_enabled.is_(True),
                NotificationPrefs.notify_time <= now.time(),
                or_(
                    NotificationPrefs.last_notified_date.is_(None),
                    NotificationPrefs.last_notified_date != today,
                ),
            )
        ).all()
        for user_id, prefs in users:
            try:
                _notify_user(session, user_id, prefs, today, now, tz)
            except Exception:
                log.exception("Daily notification failed for user %s", user_id)

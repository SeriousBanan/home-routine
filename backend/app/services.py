"""Business logic shared by routers.

`scheduling.py` stays pure; everything that needs the ORM lives here.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.models import (
    Household,
    Invite,
    Membership,
    NotificationPrefs,
    Room,
    Task,
    User,
)
from app.scheduling import compute_due, compute_status


def get_tz() -> ZoneInfo:
    return ZoneInfo(settings.app_timezone)


def now_local() -> datetime:
    return datetime.now(get_tz())


def iso_utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def user_json(user: User) -> dict:
    return {"id": user.id, "email": user.email, "display_name": user.display_name}


def room_json(room: Room) -> dict:
    return {
        "id": room.id,
        "household_id": room.household_id,
        "name": room.name,
        "sort_order": room.sort_order,
        "parent_room_id": room.parent_room_id,
        "created_at": iso_utc(room.created_at),
    }


def build_task_state(task: Task, now: datetime, tz: ZoneInfo) -> dict:
    """JSON-ready TaskState dict per the API contract."""
    due_at = compute_due(
        task.last_completed_at, task.created_at, task.period_days, task.postponed_until
    )
    status, days_overdue = compute_status(due_at, now, tz)
    return {
        "id": task.id,
        "room_id": task.room_id,
        "name": task.name,
        "period_days": task.period_days,
        "assigned_to": task.assigned_to,
        "assigned_name": task.assignee.display_name if task.assignee is not None else None,
        "active": task.active,
        "last_completed_at": iso_utc(task.last_completed_at),
        "created_at": iso_utc(task.created_at),
        "due_at": iso_utc(due_at),
        "days_overdue": days_overdue,
        "status": status,
    }


def get_membership(db: Session, user_id: int, household_id: int) -> Membership | None:
    return db.scalar(
        select(Membership).where(
            Membership.user_id == user_id, Membership.household_id == household_id
        )
    )


def require_membership(db: Session, user_id: int, household_id: int) -> Membership:
    if db.get(Household, household_id) is None:
        raise HTTPException(status_code=404, detail="Household not found")
    membership = get_membership(db, user_id, household_id)
    if membership is None:
        raise HTTPException(status_code=403, detail="Not a member of this household")
    return membership


def require_admin(membership: Membership) -> None:
    if membership.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")


def get_room_for_user(db: Session, user_id: int, room_id: int) -> Room:
    # 404 for both missing rooms and rooms of other households: don't leak existence.
    room = db.get(Room, room_id)
    if room is None or get_membership(db, user_id, room.household_id) is None:
        raise HTTPException(status_code=404, detail="Room not found")
    return room


def get_task_for_user(db: Session, user_id: int, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    room = db.get(Room, task.room_id)
    if room is None or get_membership(db, user_id, room.household_id) is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


def build_board_payload(db: Session, household: Household) -> dict:
    # Three flat queries total (members, rooms, tasks+assignees): no N+1 on the
    # hot polling endpoint.
    now, tz = now_local(), get_tz()
    member_rows = db.execute(
        select(User.id, User.display_name, Membership.role)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.household_id == household.id)
        .order_by(Membership.joined_at, Membership.id)
    ).all()
    rooms = db.scalars(
        select(Room)
        .where(Room.household_id == household.id)
        .order_by(Room.sort_order, Room.id)
    ).all()
    tasks = db.scalars(
        select(Task)
        .join(Room, Room.id == Task.room_id)
        .where(Room.household_id == household.id, Task.active.is_(True))
        .options(joinedload(Task.assignee))
        .order_by(Task.created_at, Task.id)
    ).all()
    tasks_by_room: dict[int, list[dict]] = {}
    for task in tasks:
        tasks_by_room.setdefault(task.room_id, []).append(build_task_state(task, now, tz))
    return {
        "household": {"id": household.id, "name": household.name},
        "members": [
            {"id": user_id, "display_name": display_name, "role": role}
            for user_id, display_name, role in member_rows
        ],
        "rooms": [
            {
                "id": room.id,
                "name": room.name,
                "sort_order": room.sort_order,
                "parent_room_id": room.parent_room_id,
                "tasks": tasks_by_room.get(room.id, []),
            }
            for room in rooms
        ],
    }


def etag_for(payload: dict) -> tuple[str, str]:
    """Serialize exactly as sent on the wire, then hash it for the ETag."""
    body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    etag = '"%s"' % hashlib.sha256(body.encode("utf-8")).hexdigest()
    return body, etag


def invite_is_valid(invite: Invite, now_utc: datetime | None = None) -> bool:
    now_utc = now_utc or datetime.now(timezone.utc)
    expires_at = invite.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return invite.revoked_at is None and expires_at > now_utc


def get_valid_invite(db: Session, token: str) -> Invite | None:
    invite = db.scalar(select(Invite).where(Invite.token == token))
    if invite is None or not invite_is_valid(invite):
        return None
    return invite


def invite_json(invite: Invite, full: bool = False) -> dict:
    url = f"{settings.app_url}/join/{invite.token}"
    if full:
        return {
            "id": invite.id,
            "token": invite.token,
            "url": url,
            "created_at": iso_utc(invite.created_at),
            "expires_at": iso_utc(invite.expires_at),
            "revoked_at": iso_utc(invite.revoked_at),
        }
    return {
        "id": invite.id,
        "token": invite.token,
        "url": url,
        "expires_at": iso_utc(invite.expires_at),
    }


def next_sort_order(db: Session, household_id: int) -> int:
    current = db.scalar(
        select(func.max(Room.sort_order)).where(Room.household_id == household_id)
    )
    return (current or 0) + 1


def get_or_create_prefs(db: Session, user_id: int) -> NotificationPrefs:
    prefs = db.get(NotificationPrefs, user_id)
    if prefs is None:
        prefs = NotificationPrefs(user_id=user_id)
        db.add(prefs)
    return prefs


def prefs_json(prefs: NotificationPrefs) -> dict:
    return {
        "notify_time": prefs.notify_time.strftime("%H:%M"),
        "push_enabled": prefs.push_enabled,
        "last_notified_date": (
            prefs.last_notified_date.isoformat()
            if prefs.last_notified_date is not None
            else None
        ),
    }

"""Task endpoints: CRUD, completion history, assignment push."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import Completion, Household, Room, Task, User
from app.push import send_push
from app.schemas import CompleteIn, TaskCreateIn, TaskUpdateIn
from app.services import (
    build_task_state,
    get_membership,
    get_room_for_user,
    get_task_for_user,
    get_tz,
    iso_utc,
    now_local,
)

router = APIRouter(tags=["tasks"])


def _validate_assignee(db: Session, assigned_to: int | None, household_id: int) -> None:
    if assigned_to is not None and get_membership(db, assigned_to, household_id) is None:
        raise HTTPException(status_code=400, detail="assigned_to must be a member of the household")


def _task_household(db: Session, task: Task) -> Household:
    room = db.get(Room, task.room_id)
    return db.get(Household, room.household_id)


@router.post("/api/rooms/{room_id}/tasks", status_code=201)
def create_task(
    room_id: int,
    body: TaskCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    room = get_room_for_user(db, user.id, room_id)
    _validate_assignee(db, body.assigned_to, room.household_id)
    task = Task(
        room_id=room.id,
        name=body.name,
        period_days=body.period_days,
        assigned_to=body.assigned_to,
        created_by=user.id,
    )
    db.add(task)
    db.commit()
    return build_task_state(task, now_local(), get_tz())


@router.patch("/api/tasks/{task_id}")
def update_task(
    task_id: int,
    body: TaskUpdateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = get_task_for_user(db, user.id, task_id)
    changed = body.model_fields_set
    if "name" in changed and body.name is not None:
        task.name = body.name
    if "period_days" in changed and body.period_days is not None:
        task.period_days = body.period_days
    reassigned_to = None
    if "assigned_to" in changed:
        if body.assigned_to is not None:
            room = db.get(Room, task.room_id)
            _validate_assignee(db, body.assigned_to, room.household_id)
        if body.assigned_to is not None and body.assigned_to != task.assigned_to:
            reassigned_to = body.assigned_to
        task.assigned_to = body.assigned_to
    if "active" in changed and body.active is not None:
        task.active = body.active
    db.commit()
    if reassigned_to is not None:
        # After the commit so the assignment is durable even if push fails.
        household = _task_household(db, task)
        send_push(
            db,
            reassigned_to,
            {"type": "assigned", "task_name": task.name, "household_name": household.name},
        )
    return build_task_state(task, now_local(), get_tz())


@router.delete("/api/tasks/{task_id}", status_code=204)
def delete_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = get_task_for_user(db, user.id, task_id)
    db.delete(task)
    db.commit()  # DB-level cascade removes completions
    return None


@router.post("/api/tasks/{task_id}/complete", status_code=201)
def complete_task(
    task_id: int,
    body: CompleteIn | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = get_task_for_user(db, user.id, task_id)
    now_utc = datetime.now(timezone.utc)
    completed_at = now_utc
    if body is not None and body.completed_at is not None:
        candidate = body.completed_at
        if candidate.tzinfo is None:
            candidate = candidate.replace(tzinfo=timezone.utc)
        candidate = candidate.astimezone(timezone.utc)
        # Offline queue flush: allow back-dated completions, never future ones.
        if candidate <= now_utc:
            completed_at = candidate
    db.add(Completion(task_id=task.id, user_id=user.id, completed_at=completed_at))
    task.last_completed_at = completed_at
    db.commit()
    return build_task_state(task, now_local(), get_tz())


@router.get("/api/tasks/{task_id}")
def get_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = get_task_for_user(db, user.id, task_id)
    rows = db.execute(
        select(Completion, User.display_name)
        .join(User, User.id == Completion.user_id)
        .where(Completion.task_id == task.id)
        .order_by(Completion.completed_at.desc(), Completion.id.desc())
    ).all()
    return {
        "task": build_task_state(task, now_local(), get_tz()),
        "completions": [
            {
                "id": completion.id,
                "user_id": completion.user_id,
                "user_name": display_name,
                "completed_at": iso_utc(completion.completed_at),
            }
            for completion, display_name in rows
        ],
    }

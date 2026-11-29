"""Pure date-based scheduling math for recurring household tasks.

This module is deliberately stdlib-only (no app/db/ORM imports) so it can be
unit-tested without any dependencies installed. All "today" logic runs in the
caller's application timezone.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

STATUS_OK = "ok"
STATUS_DUE = "due"


@dataclass(frozen=True)
class TaskTiming:
    due_at: datetime
    status: str
    days_overdue: int


def compute_due(
    last_completed_at: datetime | None,
    created_at: datetime | None,
    period_days: int,
    postponed_until: datetime | None = None,
) -> datetime:
    """When the task is next due.

    The base is the last completion (or creation for never-completed tasks);
    a postponement only applies when it pushes the due date further out.
    """
    if period_days <= 0:
        raise ValueError("period_days must be positive")
    base = last_completed_at if last_completed_at is not None else created_at
    if base is None:
        raise ValueError("created_at is required when the task was never completed")
    due_at = base + timedelta(days=period_days)
    if postponed_until is not None and postponed_until > due_at:
        due_at = postponed_until
    return due_at


def _as_tz(value: datetime, tz: ZoneInfo) -> datetime:
    # Naive values are interpreted as UTC (that is how the app stores timestamps).
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc).astimezone(tz)
    return value.astimezone(tz)


def compute_status(due_at: datetime, now: datetime, tz: ZoneInfo) -> tuple[str, int]:
    """(status, days_overdue) for a task due at due_at, as of now, in app tz.

    Date-based comparison: a task whose due date equals today is "due"
    (days_overdue == 0) even if the exact due time hasn't passed yet.
    """
    today = _as_tz(now, tz).date()
    due_date = _as_tz(due_at, tz).date()
    days_overdue = max(0, (today - due_date).days)
    status = STATUS_DUE if due_date <= today else STATUS_OK
    return status, days_overdue


def evaluate_timing(
    last_completed_at: datetime | None,
    created_at: datetime | None,
    period_days: int,
    postponed_until: datetime | None,
    now: datetime,
    tz: ZoneInfo,
) -> TaskTiming:
    due_at = compute_due(last_completed_at, created_at, period_days, postponed_until)
    status, days_overdue = compute_status(due_at, now, tz)
    return TaskTiming(due_at=due_at, status=status, days_overdue=days_overdue)

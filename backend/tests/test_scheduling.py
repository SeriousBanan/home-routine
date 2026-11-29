"""Pure-stdlib tests for the scheduling core: no DB, no app dependencies."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.scheduling import compute_due, compute_status, evaluate_timing

TZ = ZoneInfo("Europe/Moscow")

CREATED = datetime(2026, 10, 1, 12, 0, tzinfo=TZ)


def _dt(year, month, day, hour=12, minute=0):
    return datetime(year, month, day, hour, minute, tzinfo=TZ)


def test_never_completed_due_is_created_plus_period():
    assert compute_due(None, CREATED, 7, None) == CREATED + timedelta(days=7)


def test_completed_due_is_last_completion_plus_period():
    last = _dt(2026, 10, 20, 9)
    due = compute_due(last, CREATED, 7, None)
    assert due == last + timedelta(days=7)
    assert due == _dt(2026, 10, 27, 9)


def test_postponed_overrides_when_later_than_due():
    last = _dt(2026, 10, 20)
    postponed = _dt(2026, 10, 30)
    assert compute_due(last, CREATED, 7, postponed) == postponed


def test_postponed_ignored_when_earlier_than_due():
    last = _dt(2026, 10, 20)
    # Natural due date is Oct 27; the earlier postponement must not shorten it.
    postponed = _dt(2026, 10, 22)
    assert compute_due(last, CREATED, 7, postponed) == _dt(2026, 10, 27)


def test_due_on_today_is_due_with_zero_overdue():
    # Date-based: still "due" even though the exact due time is later today.
    due = _dt(2026, 11, 22, 23, 30)
    now = _dt(2026, 11, 22, 8, 0)
    assert compute_status(due, now, TZ) == ("due", 0)


def test_overdue_counts_days_across_month_boundary():
    due = _dt(2026, 11, 30, 9)
    now = _dt(2026, 12, 2, 9)
    assert compute_status(due, now, TZ) == ("due", 2)


def test_far_future_task_is_ok():
    now = _dt(2026, 11, 22, 9)
    due = now + timedelta(days=5)
    assert compute_status(due, now, TZ) == ("ok", 0)


def test_evaluate_timing_combines_due_and_status():
    timing = evaluate_timing(None, CREATED, 30, None, _dt(2026, 11, 5, 9), TZ)
    assert timing.due_at == CREATED + timedelta(days=30)  # Oct 31
    assert (timing.status, timing.days_overdue) == ("due", 5)


def test_dates_are_evaluated_in_app_timezone():
    # Due 2026-11-22 21:30 UTC == 2026-11-23 00:30 Moscow: in Moscow it is due
    # "today" and not overdue yet, even though the UTC clock is past Nov 23 07:00.
    due = datetime(2026, 11, 22, 21, 30, tzinfo=timezone.utc)
    now = datetime(2026, 11, 23, 7, 0, tzinfo=timezone.utc)
    assert compute_status(due, now, TZ) == ("due", 0)

"""Notification preference endpoints for the current user."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import User
from app.schemas import NotificationPrefsIn
from app.services import get_or_create_prefs, prefs_json

router = APIRouter(tags=["settings"])


@router.get("/api/settings/notifications")
def get_notification_prefs(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    prefs = get_or_create_prefs(db, user.id)
    db.commit()  # persist defaults if the row was just created
    return prefs_json(prefs)


@router.put("/api/settings/notifications")
def update_notification_prefs(
    body: NotificationPrefsIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = get_or_create_prefs(db, user.id)
    if body.notify_time is not None:
        if body.notify_time != prefs.notify_time:
            # Actively moving the reminder time resets the daily dedup flag,
            # so the next batch run after the new time actually notifies
            # (otherwise a mid-day change would never fire until tomorrow).
            prefs.last_notified_date = None
        prefs.notify_time = body.notify_time
    if body.push_enabled is not None:
        prefs.push_enabled = body.push_enabled
    db.commit()
    return prefs_json(prefs)

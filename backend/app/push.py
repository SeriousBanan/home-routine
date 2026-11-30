"""Web push sending (pywebpush, VAPID from config).

`send_push` never raises into callers: individual subscription failures are
logged and skipped, and endpoints that the push service reports as gone
(404/410) are deleted.
"""

import json
import logging
from datetime import datetime, timedelta, timezone

from pywebpush import WebPushException, webpush
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import PushSubscription

log = logging.getLogger(__name__)


def send_push(session: Session, user_id: int, payload: dict) -> None:
    if not settings.vapid_private_key:
        log.warning("VAPID key not configured; skipping push to user %s", user_id)
        return
    subscriptions = session.scalars(
        select(PushSubscription).where(PushSubscription.user_id == user_id)
    ).all()
    if not subscriptions:
        log.info("Push skipped: user %s has no subscriptions", user_id)
        return
    data = json.dumps(payload)
    claims = {
        "sub": settings.vapid_subject,
        "exp": int((datetime.now(timezone.utc) + timedelta(hours=12)).timestamp()),
    }
    for subscription in subscriptions:
        try:
            response = webpush(
                subscription_info={
                    "endpoint": subscription.endpoint,
                    "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
                },
                data=data,
                # pywebpush 2.x derives the public key from the private one.
                vapid_private_key=settings.vapid_private_key,
                vapid_claims=claims,
            )
            status = getattr(response, "status_code", None) or "sent"
            log.info("Push delivered to user %s (HTTP %s)", user_id, status)
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status in (404, 410):
                session.delete(subscription)
                session.commit()
                log.info(
                    "Removed expired push subscription %s (status %s)", subscription.id, status
                )
            else:
                log.warning("Push to user %s failed: %s", user_id, exc)
        except Exception as exc:  # noqa: BLE001 — push must never break request handling
            log.warning("Unexpected push error for user %s: %s", user_id, exc)

"""Manual push delivery test.

Run inside the backend container:

    docker compose exec backend python -m app.send_test_push

Sends one test notification to every push subscription in the database and
prints the push service's response per subscription, so delivery problems
become visible instead of silently swallowed by the request handlers.
"""

import json
import logging
from datetime import datetime, timedelta, timezone

from pywebpush import WebPushException, webpush
from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal
from app.models import PushSubscription

logging.disable(logging.WARNING)  # keep the console output readable

PAYLOAD = {
    "type": "assigned",
    "task_name": "Test push from home-routine",
    "household_name": "Home Routine",
}


def _host(endpoint: str) -> str:
    try:
        return endpoint.split("//", 1)[1].split("/", 1)[0]
    except (IndexError, AttributeError):
        return endpoint


def main() -> None:
    if not settings.vapid_private_key:
        print("ERROR: VAPID_PRIVATE_KEY is empty in the backend environment.")
        print("Generate a pair, put it in .env and re-run ./deploy.sh.")
        return

    claims = {
        "sub": settings.vapid_subject,
        "exp": int((datetime.now(timezone.utc) + timedelta(hours=12)).timestamp()),
    }
    data = json.dumps(PAYLOAD)

    with SessionLocal() as session:
        subs = session.scalars(select(PushSubscription)).all()
        if not subs:
            print("No push subscriptions in the database.")
            print("Open the app -> Settings -> Notifications -> Subscribe on each device.")
            return

        print(f"Public key prefix: {settings.vapid_public_key[:24]!r}...")
        print(f"Sending a test push to {len(subs)} subscription(s)...")
        for sub in subs:
            host = _host(sub.endpoint)
            try:
                webpush(
                    subscription_info={
                        "endpoint": sub.endpoint,
                        "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                    },
                    data=data,
                    vapid_private_key=settings.vapid_private_key,
                    vapid_claims=dict(claims),
                )
                print(f"[OK]   user={sub.user_id} via {host}")
            except WebPushException as exc:
                response = getattr(exc, "response", None)
                status = getattr(response, "status_code", None)
                body = ""
                if response is not None:
                    body = (getattr(response, "text", "") or "")[:300]
                print(f"[FAIL] user={sub.user_id} via {host} status={status} {body}")
            except Exception as exc:  # noqa: BLE001 — report everything raw
                print(f"[FAIL] user={sub.user_id} via {host} error={exc!r}")


if __name__ == "__main__":
    main()

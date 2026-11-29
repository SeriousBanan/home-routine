"""Push subscription endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import PushSubscription, User
from app.schemas import PushSubscribeIn, PushUnsubscribeIn
from app.services import iso_utc

router = APIRouter(tags=["push"])


@router.post("/api/push/subscribe", status_code=201)
def subscribe(
    body: PushSubscribeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Upsert keyed on endpoint: re-registering a device refreshes keys/owner.
    subscription = db.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == body.endpoint)
    )
    if subscription is None:
        subscription = PushSubscription(
            user_id=user.id,
            endpoint=body.endpoint,
            p256dh=body.keys.p256dh,
            auth=body.keys.auth,
        )
        db.add(subscription)
    else:
        subscription.user_id = user.id
        subscription.p256dh = body.keys.p256dh
        subscription.auth = body.keys.auth
    db.commit()
    return {
        "id": subscription.id,
        "endpoint": subscription.endpoint,
        "created_at": iso_utc(subscription.created_at),
    }


@router.post("/api/push/unsubscribe", status_code=204)
def unsubscribe(
    body: PushUnsubscribeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subscription = db.scalar(
        select(PushSubscription).where(
            PushSubscription.endpoint == body.endpoint,
            PushSubscription.user_id == user.id,
        )
    )
    if subscription is not None:
        db.delete(subscription)
        db.commit()
    return None

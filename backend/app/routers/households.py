"""Household, membership, invite and board endpoints."""

import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import Household, Invite, Membership, User
from app.schemas import HouseholdCreateIn, JoinIn
from app.services import (
    build_board_payload,
    etag_for,
    get_membership,
    get_or_create_prefs,
    get_valid_invite,
    invite_is_valid,
    invite_json,
    iso_utc,
    require_admin,
    require_membership,
)

router = APIRouter(tags=["households"])


@router.post("/api/households", status_code=201)
def create_household(
    body: HouseholdCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    household = Household(name=body.name)
    db.add(household)
    db.flush()
    db.add(Membership(user_id=user.id, household_id=household.id, role="admin"))
    get_or_create_prefs(db, user.id)
    db.commit()
    return {"id": household.id, "name": household.name, "role": "admin"}


@router.get("/api/households")
def list_households(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    rows = db.execute(
        select(Household.id, Household.name, Membership.role)
        .join(Membership, Membership.household_id == Household.id)
        .where(Membership.user_id == user.id)
        .order_by(Membership.joined_at, Membership.id)
    ).all()
    return [{"id": household_id, "name": name, "role": role} for household_id, name, role in rows]


@router.post("/api/households/join", status_code=201)
def join_household(
    body: JoinIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    invite = get_valid_invite(db, body.invite_token)
    if invite is None:
        raise HTTPException(status_code=400, detail="Invalid or expired invite token")
    if get_membership(db, user.id, invite.household_id) is not None:
        raise HTTPException(status_code=409, detail="Already a member of this household")
    db.add(Membership(user_id=user.id, household_id=invite.household_id, role="member"))
    db.commit()
    household = db.get(Household, invite.household_id)
    return {"household_id": household.id, "household_name": household.name}


@router.get("/api/households/{household_id}/board")
def get_board(
    household_id: int,
    if_none_match: str | None = Header(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(db, user.id, household_id)
    household = db.get(Household, household_id)
    body, etag = etag_for(build_board_payload(db, household))
    header = (if_none_match or "").strip()
    if header == "*" or header == etag or header == "W/" + etag:
        return Response(status_code=304, headers={"ETag": etag})
    return Response(content=body, media_type="application/json", headers={"ETag": etag})


@router.get("/api/households/{household_id}/members")
def list_members(
    household_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(db, user.id, household_id)
    rows = db.execute(
        select(User.id, User.display_name, Membership.role, Membership.joined_at)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.household_id == household_id)
        .order_by(Membership.joined_at, Membership.id)
    ).all()
    return [
        {
            "id": member_id,
            "display_name": display_name,
            "role": role,
            "joined_at": iso_utc(joined_at),
        }
        for member_id, display_name, role, joined_at in rows
    ]


@router.delete("/api/households/{household_id}", status_code=204)
def delete_household(
    household_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = require_membership(db, user.id, household_id)
    require_admin(membership)
    db.delete(db.get(Household, household_id))
    db.commit()  # DB-level ON DELETE CASCADE removes members/invites/rooms/tasks/completions
    return None


@router.delete("/api/households/{household_id}/members/{member_id}", status_code=204)
def remove_member(
    household_id: int,
    member_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = require_membership(db, user.id, household_id)
    require_admin(membership)
    if member_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot remove yourself")
    target = get_membership(db, member_id, household_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Member not found")
    if target.role == "admin":
        admin_count = db.scalar(
            select(func.count())
            .select_from(Membership)
            .where(Membership.household_id == household_id, Membership.role == "admin")
        )
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last admin")
    db.delete(target)
    db.commit()
    return None


@router.post("/api/households/{household_id}/invites", status_code=201)
def create_invite(
    household_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = require_membership(db, user.id, household_id)
    require_admin(membership)
    invite = Invite(
        household_id=household_id,
        token=secrets.token_urlsafe(24),
        created_by=user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(invite)
    db.commit()
    return invite_json(invite)


@router.get("/api/households/{household_id}/invites")
def list_invites(
    household_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = require_membership(db, user.id, household_id)
    require_admin(membership)
    invites = db.scalars(
        select(Invite).where(Invite.household_id == household_id).order_by(Invite.id)
    ).all()
    return [invite_json(invite, full=True) for invite in invites]


@router.delete("/api/invites/{invite_id}", status_code=204)
def revoke_invite(
    invite_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    invite = db.get(Invite, invite_id)
    if invite is None:
        raise HTTPException(status_code=404, detail="Invite not found")
    membership = get_membership(db, user.id, invite.household_id)
    # 404 for both foreign invites and non-admins: don't leak existence.
    if membership is None or membership.role != "admin":
        raise HTTPException(status_code=404, detail="Invite not found")
    if invite.revoked_at is None:
        invite.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return None


@router.get("/api/invites/{token}")
def get_invite(token: str, db: Session = Depends(get_db)):
    invite = db.scalar(select(Invite).where(Invite.token == token))
    if invite is None:
        raise HTTPException(status_code=404, detail="Invite not found")
    household = db.get(Household, invite.household_id)
    return {
        "household_id": invite.household_id,
        "household_name": household.name,
        "valid": invite_is_valid(invite),
    }

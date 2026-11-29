"""Auth endpoints: register/login via invite, refresh cookie, logout, me."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.deps import get_current_user, get_db
from app.models import Household, Membership, User
from app.schemas import LoginIn, RegisterIn
from app.security import (
    TokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.services import get_or_create_prefs, get_valid_invite, user_json

router = APIRouter(tags=["auth"])


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key="refresh_token",
        value=token,
        max_age=settings.jwt_refresh_ttl_seconds,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/auth",
    )


@router.post("/api/auth/register", status_code=201)
def register(body: RegisterIn, response: Response, db: Session = Depends(get_db)):
    if body.invite_token is not None:
        invite = get_valid_invite(db, body.invite_token)
        if invite is None:
            raise HTTPException(status_code=400, detail="Invalid or expired invite token")
    else:
        # Bootstrap: on a fresh install the very first account may register
        # without an invite; afterwards registration stays invite-only.
        if db.scalar(select(func.count()).select_from(User)) > 0:
            raise HTTPException(status_code=400, detail="Invalid or expired invite token")
        invite = None
    email = body.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)) is not None:
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(
        email=email,
        password_hash=hash_password(body.password),
        display_name=body.display_name,
    )
    db.add(user)
    db.flush()
    household = None
    if invite is not None:
        db.add(Membership(user_id=user.id, household_id=invite.household_id, role="member"))
        household = db.get(Household, invite.household_id)
    get_or_create_prefs(db, user.id)
    db.commit()
    _set_refresh_cookie(response, create_refresh_token(user.id))
    return {
        "access_token": create_access_token(user.id),
        "user": user_json(user),
        "household": {"id": household.id, "name": household.name} if household else None,
    }


@router.post("/api/auth/login")
def login(body: LoginIn, response: Response, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(user.password_hash, body.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    # scalars() unwraps the Row so attribute access works on the entity itself.
    household = db.scalars(
        select(Household)
        .join(Membership, Membership.household_id == Household.id)
        .where(Membership.user_id == user.id)
        .order_by(Membership.joined_at, Membership.id)
        .limit(1)
    ).first()
    _set_refresh_cookie(response, create_refresh_token(user.id))
    return {
        "access_token": create_access_token(user.id),
        "user": user_json(user),
        "household": {"id": household.id, "name": household.name} if household else None,
    }


@router.post("/api/auth/refresh")
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(status_code=401, detail="Missing refresh token")
    try:
        user_id = decode_token(token, "refresh")
    except TokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    if db.get(User, user_id) is None:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    _set_refresh_cookie(response, create_refresh_token(user_id))
    return {"access_token": create_access_token(user_id)}


@router.post("/api/auth/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(
        key="refresh_token",
        path="/api/auth",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    return None


@router.get("/api/auth/me")
def me(user: User = Depends(get_current_user)):
    return user_json(user)

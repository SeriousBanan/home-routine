"""Request-body schemas (pydantic v2)."""

from datetime import datetime, time

from pydantic import BaseModel, Field


class RegisterIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=1024)
    display_name: str = Field(min_length=1, max_length=255)
    # None on a fresh install: the first account bootstraps the system,
    # after that registration is invite-only.
    invite_token: str | None = Field(default=None, min_length=1)


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=1024)


class HouseholdCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)


class JoinIn(BaseModel):
    invite_token: str = Field(min_length=1)


class RoomCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    parent_room_id: int | None = None


class RoomUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    sort_order: int | None = None


class TaskCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    period_days: int = Field(gt=0)
    assigned_to: int | None = None


class TaskUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    period_days: int | None = Field(default=None, gt=0)
    assigned_to: int | None = None
    active: bool | None = None


class CompleteIn(BaseModel):
    completed_at: datetime | None = None


class PushKeysIn(BaseModel):
    p256dh: str = Field(min_length=1)
    auth: str = Field(min_length=1)


class PushSubscribeIn(BaseModel):
    endpoint: str = Field(min_length=1, max_length=2048)
    keys: PushKeysIn


class PushUnsubscribeIn(BaseModel):
    endpoint: str = Field(min_length=1, max_length=2048)


class NotificationPrefsIn(BaseModel):
    notify_time: time | None = None
    push_enabled: bool | None = None

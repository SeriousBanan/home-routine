"""Room endpoints."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import Room, User
from app.schemas import RoomCreateIn, RoomUpdateIn
from app.services import get_room_for_user, next_sort_order, require_membership, room_json

router = APIRouter(tags=["rooms"])


@router.post("/api/households/{household_id}/rooms", status_code=201)
def create_room(
    household_id: int,
    body: RoomCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(db, user.id, household_id)
    if body.parent_room_id is not None:
        parent = db.get(Room, body.parent_room_id)
        if parent is None or parent.household_id != household_id:
            raise HTTPException(
                status_code=400, detail="parent_room_id must reference a room in the same household"
            )
    room = Room(
        household_id=household_id,
        name=body.name,
        sort_order=next_sort_order(db, household_id),
        parent_room_id=body.parent_room_id,
    )
    db.add(room)
    db.commit()
    return room_json(room)


@router.patch("/api/rooms/{room_id}")
def update_room(
    room_id: int,
    body: RoomUpdateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    room = get_room_for_user(db, user.id, room_id)
    if body.name is not None:
        room.name = body.name
    if body.sort_order is not None:
        room.sort_order = body.sort_order
    db.commit()
    return room_json(room)


@router.delete("/api/rooms/{room_id}", status_code=204)
def delete_room(
    room_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    room = get_room_for_user(db, user.id, room_id)
    db.delete(room)
    db.commit()  # DB-level cascade removes tasks and their completions
    return None

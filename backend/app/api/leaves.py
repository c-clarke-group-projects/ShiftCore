feature/SC-304-employee-self-service
"""Employee leave and unavailability request API."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.core.security import CurrentUser, require_roles
from app.models import LeaveRequest
from app.schemas.leave import LeaveRequestCreate, LeaveRequestOut


router = APIRouter(
    prefix="/api/leaves",
    tags=["Leave Requests"],
)


@router.post(
    "/",
    response_model=LeaveRequestOut,
    status_code=status.HTTP_201_CREATED,
)
def create_leave_request(
    request: LeaveRequestCreate,
   current_user: CurrentUser = Depends(require_roles("staff")),
    db: Session = Depends(get_db_session),
):
    leave_request = LeaveRequest(
        staff_id=current_user.id,
        request_type=request.request_type,
        start_date=request.start_date,
        end_date=request.end_date,
        reason=request.reason,
    )

    db.add(leave_request)
    db.commit()
    db.refresh(leave_request)

    return leave_request

"""[SC-203] Leave, medical, and unavailability request + approval endpoints."""

from datetime import date as DateType
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db_session
from app.models import LeaveRequest, LeaveStatus, LeaveType, Staff

router = APIRouter(prefix="/api/leaves", tags=["leave management"])


class LeaveCreateRequest(BaseModel):
    staff_id: int
    leave_type: Literal["annual", "medical", "unavailability"] = "annual"
    start_date: DateType
    end_date: DateType
    reason: str | None = Field(default=None, max_length=255)
    auto_approve: bool = Field(
        default=False,
        description="If true, immediately mark approved (e.g. supervisor-entered unavailability).",
    )


class LeaveDecisionRequest(BaseModel):
    status: Literal["approved", "rejected"]
    reason: str | None = Field(default=None, max_length=255)


class LeaveOut(BaseModel):
    id: int
    staff_id: int
    employee_code: str
    staff_name: str
    leave_type: str
    start_date: str
    end_date: str
    reason: str | None
    status: str


def _to_leave_out(row: LeaveRequest) -> LeaveOut:
    return LeaveOut(
        id=row.id,
        staff_id=row.staff_id,
        employee_code=row.staff.employee_code if row.staff else f"EMP-{row.staff_id}",
        staff_name=row.staff.full_name if row.staff else f"Staff #{row.staff_id}",
        leave_type=row.leave_type,
        start_date=row.start_date.isoformat(),
        end_date=row.end_date.isoformat(),
        reason=row.reason,
        status=row.status,
    )


@router.post("", response_model=LeaveOut, status_code=status.HTTP_201_CREATED)
def create_leave_request(
    payload: LeaveCreateRequest,
    session: Session = Depends(get_db_session),
) -> LeaveOut:
    if payload.end_date < payload.start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="end_date cannot be earlier than start_date.",
        )

    staff = session.scalar(select(Staff).where(Staff.id == payload.staff_id))
    if staff is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Staff with id={payload.staff_id} not found.",
        )

    initial_status = (
        LeaveStatus.APPROVED.value
        if (payload.auto_approve or payload.leave_type == LeaveType.UNAVAILABILITY.value)
        else LeaveStatus.PENDING.value
    )

    row = LeaveRequest(
        staff_id=payload.staff_id,
        leave_type=payload.leave_type,
        start_date=payload.start_date,
        end_date=payload.end_date,
        reason=payload.reason,
        status=initial_status,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    row.staff = staff
    return _to_leave_out(row)


@router.get("", response_model=list[LeaveOut])
def list_leave_requests(
    staff_id: int | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    session: Session = Depends(get_db_session),
) -> list[LeaveOut]:
    stmt = select(LeaveRequest).options(selectinload(LeaveRequest.staff)).order_by(LeaveRequest.id.desc())
    if staff_id is not None:
        stmt = stmt.where(LeaveRequest.staff_id == staff_id)
    if status_filter is not None:
        stmt = stmt.where(LeaveRequest.status == status_filter)
    rows = session.scalars(stmt).all()
    return [_to_leave_out(r) for r in rows]


@router.patch("/{leave_id}/decision", response_model=LeaveOut)
def decide_leave_request(
    leave_id: int,
    payload: LeaveDecisionRequest,
    session: Session = Depends(get_db_session),
) -> LeaveOut:
    row = session.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == leave_id)
        .options(selectinload(LeaveRequest.staff))
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Leave request id={leave_id} not found.",
        )

    row.status = payload.status
    if payload.reason is not None:
        row.reason = payload.reason
    session.commit()
    session.refresh(row)
    return _to_leave_out(row)


@router.delete("/{leave_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_leave_request(
    leave_id: int,
    session: Session = Depends(get_db_session),
) -> None:
    row = session.scalar(select(LeaveRequest).where(LeaveRequest.id == leave_id))
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Leave request id={leave_id} not found.",
        )
    session.delete(row)
    session.commit()
develop

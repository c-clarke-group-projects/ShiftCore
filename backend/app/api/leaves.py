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
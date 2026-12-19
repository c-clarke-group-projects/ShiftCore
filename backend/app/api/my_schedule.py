
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.core.security import CurrentUser, require_roles
from app.models import RosterAssignment, RosterVersion
from app.schemas.my_schedule import WeeklyScheduleOut

router = APIRouter(
    prefix="/api/my-schedule",
    tags=["My Schedule"],
)


@router.get("/week", response_model=WeeklyScheduleOut)
def get_my_weekly_schedule(
    week_start: date,
    current_user: CurrentUser = Depends(require_roles("staff")),
    db: Session = Depends(get_db_session),
):
    week_end = week_start + timedelta(days=7)

    statement = (
        select(RosterAssignment)
        .join(
            RosterVersion,
            RosterAssignment.roster_version_id == RosterVersion.id,
        )
        .where(
            RosterAssignment.staff_id == current_user.id,
            RosterAssignment.work_date >= week_start,
            RosterAssignment.work_date < week_end,
            RosterVersion.is_published.is_(True),
        )
        .order_by(RosterAssignment.work_date)
    )

    assignments = db.scalars(statement).all()
    weekly_minutes = sum(
        assignment.net_minutes for assignment in assignments
    )

    return {
        "week_start": week_start,
        "week_end": week_end - timedelta(days=1),
        "weekly_hours": round(weekly_minutes / 60, 2),
        "shifts": assignments,
    }

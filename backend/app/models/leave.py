
"""SQLAlchemy model for employee leave requests."""

from datetime import date, datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Integer,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class LeaveRequest(Base):
    __tablename__ = "leave_requests"

    __table_args__ = (
        CheckConstraint(
            "start_date <= end_date",
            name="ck_leave_request_valid_dates",
        ),
        CheckConstraint(
            "request_type IN ('LEAVE', 'UNAVAILABILITY')",
            name="ck_leave_request_type",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    # Staff FK will be added when the Staff table is integrated.
    staff_id: Mapped[int] = mapped_column(
        Integer, index=True, nullable=False
    )

    request_type: Mapped[str] = mapped_column(
        String(20), nullable=False
    )

    start_date: Mapped[date] = mapped_column(
        Date, nullable=False, index=True
    )

    end_date: Mapped[date] = mapped_column(
        Date, nullable=False
    )

    reason: Mapped[str] = mapped_column(
        String(500), nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(20), default="PENDING", nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

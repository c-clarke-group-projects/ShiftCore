"""SQLAlchemy models for roster persistence."""
from app.models.shift_type import ShiftType
from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Roster(Base):
    __tablename__ = "rosters"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)

    # Site relationship will be added when the Site model is integrated.
    site_id: Mapped[int] = mapped_column(Integer, nullable=True)

    start_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    num_days: Mapped[int] = mapped_column(Integer, default=7, nullable=False)
    regime: Mapped[str] = mapped_column(
        String(50), default="shop_and_office", nullable=False
    )
    rule_pack_version: Mapped[str] = mapped_column(
        String(50), default="SL-2026-v1", nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(32), default="DRAFT", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    versions: Mapped[list["RosterVersion"]] = relationship(
        back_populates="roster",
        cascade="all, delete-orphan",
        order_by="RosterVersion.version_number.desc()",
    )


class RosterVersion(Base):
    __tablename__ = "roster_versions"

    __table_args__ = (
        UniqueConstraint(
            "roster_id",
            "version_number",
            name="uq_roster_version_number",
        ),
        CheckConstraint(
            "version_number > 0",
            name="ck_roster_version_positive_number",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    roster_id: Mapped[int] = mapped_column(
        ForeignKey("rosters.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )

    version_number: Mapped[int] = mapped_column(
        Integer, default=1, nullable=False
    )
    solver_status: Mapped[str] = mapped_column(
        String(32), default="OPTIMAL", nullable=False
    )
    fairness_score: Mapped[float] = mapped_column(Float, nullable=True)
    notes: Mapped[str] = mapped_column(String(255), nullable=True)

    is_published: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    published_by: Mapped[str] = mapped_column(String(150), nullable=True)
    published_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    roster: Mapped["Roster"] = relationship(back_populates="versions")

    assignments: Mapped[list["RosterAssignment"]] = relationship(
        back_populates="roster_version",
        cascade="all, delete-orphan",
    )


class RosterAssignment(Base):
    __tablename__ = "roster_assignments"

    __table_args__ = (
        UniqueConstraint(
            "roster_version_id",
            "work_date",
            "shift_type_id",
            "staff_id",
            name="uq_version_date_shift_staff",
        ),
        CheckConstraint(
            "net_minutes >= 0",
            name="ck_roster_assignment_nonnegative_minutes",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    roster_version_id: Mapped[int] = mapped_column(
        ForeignKey("roster_versions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )

    work_date: Mapped[date] = mapped_column(
        Date, index=True, nullable=False
    )

    shift_type_id: Mapped[int] = mapped_column(
        ForeignKey("shift_types.id"),
        nullable=False,
    )

    # Staff FK will be added when the Staff table is integrated.
    staff_id: Mapped[int] = mapped_column(
        Integer, index=True, nullable=False
    )

    net_minutes: Mapped[int] = mapped_column(
        Integer, default=480, nullable=False
    )
    is_night: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    is_locked: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    diff_status: Mapped[str] = mapped_column(
        String(32), default="UNCHANGED", nullable=False
    )

    roster_version: Mapped["RosterVersion"] = relationship(
        back_populates="assignments"
    )

    shift_type: Mapped["ShiftType"] = relationship()
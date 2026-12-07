from datetime import time

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, String, Time, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class ShiftType(Base):
    __tablename__ = "shift_types"
    __table_args__ = (
        CheckConstraint("start_time <> end_time", name="ck_shift_types_distinct_times"),
        CheckConstraint("break_minutes >= 0", name="ck_shift_types_nonnegative_break"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    break_minutes: Mapped[int] = mapped_column(Integer)
    is_night: Mapped[bool] = mapped_column(Boolean, default=False)

    coverage_requirement: Mapped["CoverageRequirement | None"] = relationship(
        back_populates="shift_type", cascade="all, delete-orphan"
    )


class CoverageRequirement(Base):
    __tablename__ = "coverage_requirements"
    __table_args__ = (
        CheckConstraint("required_staff >= 0", name="ck_coverage_nonnegative_staff"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    shift_type_id: Mapped[int] = mapped_column(
        ForeignKey("shift_types.id", ondelete="CASCADE"), unique=True
    )
    required_staff: Mapped[int] = mapped_column(Integer)

    shift_type: Mapped[ShiftType] = relationship(back_populates="coverage_requirement")
    skill_requirements: Mapped[list["SkillRequirement"]] = relationship(
        back_populates="coverage_requirement", cascade="all, delete-orphan"
    )


class SkillRequirement(Base):
    __tablename__ = "skill_requirements"
    __table_args__ = (
        CheckConstraint("required_count > 0", name="ck_skill_requirements_positive_count"),
        UniqueConstraint(
            "coverage_requirement_id", "skill_name", name="uq_coverage_skill_name"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    coverage_requirement_id: Mapped[int] = mapped_column(
        ForeignKey("coverage_requirements.id", ondelete="CASCADE"), index=True
    )
    skill_name: Mapped[str] = mapped_column(String(80))
    required_count: Mapped[int] = mapped_column(Integer)

    coverage_requirement: Mapped[CoverageRequirement] = relationship(
        back_populates="skill_requirements"
    )

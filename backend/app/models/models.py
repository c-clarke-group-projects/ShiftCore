"""SQLAlchemy ORM models and enums for ShiftCore."""

from datetime import datetime, timezone
import enum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


class UserRole(str, enum.Enum):
    ADMIN = "admin"
    SUPERVISOR = "supervisor"
    STAFF = "staff"


class LeaveType(str, enum.Enum):
    ANNUAL = "annual"
    MEDICAL = "medical"
    UNAVAILABILITY = "unavailability"


class LeaveStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class RosterStatus(str, enum.Enum):
    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class Site(Base):
    __tablename__ = "sites"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, nullable=False)
    timezone = Column(String(64), default="Asia/Colombo", nullable=False)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(32), default=UserRole.STAFF.value, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class Staff(Base):
    __tablename__ = "staff"

    id = Column(Integer, primary_key=True, index=True)
    employee_code = Column(String(50), unique=True, index=True, nullable=False)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    role_title = Column(String(100), nullable=False)
    site_id = Column(Integer, ForeignKey("sites.id"), nullable=True)
    hourly_rate = Column(Float, default=650.0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    contract = relationship("Contract", back_populates="staff", uselist=False, cascade="all, delete-orphan")
    skills = relationship("StaffSkill", back_populates="staff", cascade="all, delete-orphan")
    leave_requests = relationship("LeaveRequest", back_populates="staff", cascade="all, delete-orphan")


class Skill(Base):
    __tablename__ = "skills"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    description = Column(String(255), nullable=True)


class StaffSkill(Base):
    __tablename__ = "staff_skills"
    __table_args__ = (UniqueConstraint("staff_id", "skill_id", name="uq_staff_skill"),)

    id = Column(Integer, primary_key=True, index=True)
    staff_id = Column(Integer, ForeignKey("staff.id"), nullable=False)
    skill_id = Column(Integer, ForeignKey("skills.id"), nullable=False)

    staff = relationship("Staff", back_populates="skills")
    skill = relationship("Skill")


class Contract(Base):
    __tablename__ = "contracts"

    id = Column(Integer, primary_key=True, index=True)
    staff_id = Column(Integer, ForeignKey("staff.id"), unique=True, nullable=False)
    contract_type = Column(String(50), default="full_time", nullable=False)
    max_weekly_hours = Column(Integer, default=45, nullable=False)
    min_rest_hours = Column(Integer, default=11, nullable=False)

    staff = relationship("Staff", back_populates="contract")


class LeaveRequest(Base):
    __tablename__ = "leave_requests"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="ck_leave_requests_valid_dates"),
    )

    id = Column(Integer, primary_key=True, index=True)
    staff_id = Column(Integer, ForeignKey("staff.id", ondelete="CASCADE"), index=True, nullable=False)
    leave_type = Column(String(32), default=LeaveType.ANNUAL.value, nullable=False)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    reason = Column(String(255), nullable=True)
    status = Column(String(32), default=LeaveStatus.PENDING.value, nullable=False)

    staff = relationship("Staff", back_populates="leave_requests")


class ShiftType(Base):
    __tablename__ = "shift_types"
    __table_args__ = (
        CheckConstraint("start_time <> end_time", name="ck_shift_types_distinct_times"),
        CheckConstraint("break_minutes >= 0", name="ck_shift_types_nonnegative_break"),
    )

    id = Column(Integer, primary_key=True)
    name = Column(String(80), unique=True, nullable=False)
    start_time = Column(Time, nullable=False)
    end_time = Column(Time, nullable=False)
    break_minutes = Column(Integer, default=60, nullable=False)
    is_night = Column(Boolean, default=False, nullable=False)

    coverage_requirement = relationship(
        "CoverageRequirement",
        back_populates="shift_type",
        uselist=False,
        cascade="all, delete-orphan",
    )


class CoverageRequirement(Base):
    __tablename__ = "coverage_requirements"
    __table_args__ = (
        CheckConstraint("required_staff >= 0", name="ck_coverage_nonnegative_staff"),
    )

    id = Column(Integer, primary_key=True)
    shift_type_id = Column(
        Integer,
        ForeignKey("shift_types.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    required_staff = Column(Integer, default=1, nullable=False)

    shift_type = relationship("ShiftType", back_populates="coverage_requirement")
    skill_requirements = relationship(
        "SkillRequirement",
        back_populates="coverage_requirement",
        cascade="all, delete-orphan",
    )


class SkillRequirement(Base):
    __tablename__ = "skill_requirements"
    __table_args__ = (
        CheckConstraint("required_count > 0", name="ck_skill_requirements_positive_count"),
        UniqueConstraint("coverage_requirement_id", "skill_name", name="uq_coverage_skill_name"),
    )

    id = Column(Integer, primary_key=True)
    coverage_requirement_id = Column(
        Integer,
        ForeignKey("coverage_requirements.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    skill_name = Column(String(80), nullable=False)
    required_count = Column(Integer, default=1, nullable=False)

    coverage_requirement = relationship("CoverageRequirement", back_populates="skill_requirements")


class Roster(Base):
    __tablename__ = "rosters"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False)
    site_id = Column(Integer, ForeignKey("sites.id"), nullable=True)
    start_date = Column(Date, index=True, nullable=False)
    num_days = Column(Integer, default=7, nullable=False)
    regime = Column(String(50), default="shop_and_office", nullable=False)
    rule_pack_version = Column(String(50), default="SL-2026-v1", nullable=False)
    status = Column(String(32), default=RosterStatus.DRAFT.value, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    versions = relationship(
        "RosterVersion",
        back_populates="roster",
        cascade="all, delete-orphan",
        order_by="RosterVersion.version_number.desc()",
    )


class RosterVersion(Base):
    __tablename__ = "roster_versions"
    __table_args__ = (
        UniqueConstraint("roster_id", "version_number", name="uq_roster_version_number"),
    )

    id = Column(Integer, primary_key=True, index=True)
    roster_id = Column(Integer, ForeignKey("rosters.id", ondelete="CASCADE"), index=True, nullable=False)
    version_number = Column(Integer, default=1, nullable=False)
    solver_status = Column(String(32), default="OPTIMAL", nullable=False)
    fairness_score = Column(Float, nullable=True)
    notes = Column(String(255), nullable=True)
    is_published = Column(Boolean, default=False, nullable=False)
    published_by = Column(String(150), nullable=True)
    published_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    roster = relationship("Roster", back_populates="versions")
    assignments = relationship(
        "RosterAssignment",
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
    )

    id = Column(Integer, primary_key=True, index=True)
    roster_version_id = Column(
        Integer,
        ForeignKey("roster_versions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    work_date = Column(Date, index=True, nullable=False)
    shift_type_id = Column(Integer, ForeignKey("shift_types.id"), nullable=False)
    staff_id = Column(Integer, ForeignKey("staff.id"), nullable=False)
    net_minutes = Column(Integer, default=480, nullable=False)
    is_night = Column(Boolean, default=False, nullable=False)
    is_locked = Column(Boolean, default=False, nullable=False)
    diff_status = Column(String(32), default="UNCHANGED", nullable=False)

    roster_version = relationship("RosterVersion", back_populates="assignments")
    shift_type = relationship("ShiftType")
    staff = relationship("Staff")
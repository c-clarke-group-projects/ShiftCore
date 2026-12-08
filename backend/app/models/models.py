"""SQLAlchemy ORM models and enums for ShiftCore."""

import enum

from sqlalchemy import Boolean, Column, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship

from app.core.database import Base


class UserRole(str, enum.Enum):
    admin = "admin"
    supervisor = "supervisor"
    staff = "staff"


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
    role = Column(String(32), default=UserRole.staff.value, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class Staff(Base):
    __tablename__ = "staff"

    id = Column(Integer, primary_key=True, index=True)
    employee_code = Column(String(50), unique=True, index=True, nullable=False)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    role_title = Column(String(100), nullable=False)
    site_id = Column(Integer, ForeignKey("sites.id"), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)

    contract = relationship("Contract", back_populates="staff", uselist=False, cascade="all, delete-orphan")
    skills = relationship("StaffSkill", back_populates="staff", cascade="all, delete-orphan")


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


class ShiftType(Base):
    __tablename__ = "shift_types"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    start_time = Column(String(10), nullable=False)
    end_time = Column(String(10), nullable=False)
    break_minutes = Column(Integer, default=60, nullable=False)
    is_night = Column(Boolean, default=False, nullable=False)

    coverage = relationship("CoverageRequirement", back_populates="shift_type", uselist=False, cascade="all, delete-orphan")
    skill_requirements = relationship("SkillRequirement", back_populates="shift_type", cascade="all, delete-orphan")


class CoverageRequirement(Base):
    __tablename__ = "coverage_requirements"

    id = Column(Integer, primary_key=True, index=True)
    shift_type_id = Column(Integer, ForeignKey("shift_types.id"), unique=True, nullable=False)
    required_staff = Column(Integer, default=1, nullable=False)

    shift_type = relationship("ShiftType", back_populates="coverage")


class SkillRequirement(Base):
    __tablename__ = "skill_requirements"
    __table_args__ = (UniqueConstraint("shift_type_id", "skill_id", name="uq_shift_skill_req"),)

    id = Column(Integer, primary_key=True, index=True)
    shift_type_id = Column(Integer, ForeignKey("shift_types.id"), nullable=False)
    skill_id = Column(Integer, ForeignKey("skills.id"), nullable=False)
    required_count = Column(Integer, default=1, nullable=False)

    shift_type = relationship("ShiftType", back_populates="skill_requirements")
    skill = relationship("Skill")
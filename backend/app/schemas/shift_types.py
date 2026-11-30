from datetime import time
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ShiftTypeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    start_time: time
    end_time: time
    break_minutes: int = Field(ge=0)
    is_night: bool = False

    @model_validator(mode="after")
    def validate_shift_times(self) -> "ShiftTypeCreate":
        if self.start_time == self.end_time:
            raise ValueError("start_time and end_time must differ")

        elapsed_seconds = (
            self.end_time.hour * 3600
            + self.end_time.minute * 60
            + self.end_time.second
            - self.start_time.hour * 3600
            - self.start_time.minute * 60
            - self.start_time.second
        )
        if elapsed_seconds < 0:
            elapsed_seconds += 24 * 60 * 60
        if self.break_minutes * 60 > elapsed_seconds:
            raise ValueError("break_minutes cannot exceed the shift duration")
        return self


class ShiftTypeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    start_time: time | None = None
    end_time: time | None = None
    break_minutes: int | None = Field(default=None, ge=0)
    is_night: bool | None = None

    @model_validator(mode="before")
    @classmethod
    def validate_patch(cls, values: Any) -> Any:
        if not isinstance(values, dict) or not values:
            raise ValueError("At least one field must be provided")
        if any(value is None for value in values.values()):
            raise ValueError("Fields cannot be null")
        return values


class ShiftTypeRead(ShiftTypeCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int


class CoverageRequirementCreate(BaseModel):
    shift_type_id: int = Field(gt=0)
    required_staff: int = Field(ge=0)


class CoverageRequirementUpdate(BaseModel):
    shift_type_id: int | None = Field(default=None, gt=0)
    required_staff: int | None = Field(default=None, ge=0)

    @model_validator(mode="before")
    @classmethod
    def validate_patch(cls, values: Any) -> Any:
        if not isinstance(values, dict) or not values:
            raise ValueError("At least one field must be provided")
        if any(value is None for value in values.values()):
            raise ValueError("Fields cannot be null")
        return values


class CoverageRequirementRead(CoverageRequirementCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int


class SkillRequirementCreate(BaseModel):
    skill_name: str = Field(min_length=1, max_length=80)
    required_count: int = Field(gt=0)


class SkillRequirementUpdate(BaseModel):
    skill_name: str | None = Field(default=None, min_length=1, max_length=80)
    required_count: int | None = Field(default=None, gt=0)

    @model_validator(mode="before")
    @classmethod
    def validate_patch(cls, values: Any) -> Any:
        if not isinstance(values, dict) or not values:
            raise ValueError("At least one field must be provided")
        if any(value is None for value in values.values()):
            raise ValueError("Fields cannot be null")
        return values


class SkillRequirementRead(SkillRequirementCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    coverage_requirement_id: int

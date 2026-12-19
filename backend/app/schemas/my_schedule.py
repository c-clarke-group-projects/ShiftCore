
from datetime import date

from pydantic import BaseModel, ConfigDict


class ShiftScheduleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    work_date: date
    shift_type_id: int
    net_minutes: int
    is_night: bool


class WeeklyScheduleOut(BaseModel):
    week_start: date
    week_end: date
    weekly_hours: float
    shifts: list[ShiftScheduleOut]

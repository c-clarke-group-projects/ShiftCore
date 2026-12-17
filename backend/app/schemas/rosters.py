from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class RosterVersionHistoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    roster_id: int
    version_number: int
    solver_status: str
    fairness_score: float | None
    notes: str | None
    is_published: bool
    published_by: str | None
    published_at: datetime | None
    created_at: datetime
    assignment_count: int




class RosterPublishRequest(BaseModel):
    published_by: str | None = Field(
        default=None,
        min_length=1,
        max_length=150,
    )
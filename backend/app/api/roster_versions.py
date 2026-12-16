"""FastAPI endpoints for roster persistence, version history, publish workflow, and Excel/PDF export."""

from datetime import date as DateType, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db_session
from app.models import (
    Roster,
    RosterAssignment,
    RosterStatus,
    RosterVersion,
)
from app.services.roster_exporter import export_roster_version_pdf, export_roster_version_xlsx

router = APIRouter(prefix="/api/rosters/versions", tags=["roster versions & export"])


class PersistAssignmentInput(BaseModel):
    date: DateType
    shift_type_id: int
    staff_id: int
    net_minutes: int = Field(default=480, ge=0)
    is_night: bool = False
    is_locked: bool = False
    diff_status: Literal["UNCHANGED", "REASSIGNED", "ADDED"] = "UNCHANGED"


class SaveRosterVersionRequest(BaseModel):
    roster_id: int | None = None
    name: str = Field(default="Weekly Operations Roster", min_length=2, max_length=150)
    start_date: DateType
    num_days: int = Field(default=7, ge=1, le=31)
    regime: str = "shop_and_office"
    rule_pack_version: str = "SL-2026-v1"
    solver_status: str = "OPTIMAL"
    fairness_score: float | None = None
    notes: str | None = None
    assignments: list[PersistAssignmentInput]


class RosterVersionSummaryOut(BaseModel):
    id: int
    roster_id: int
    roster_name: str
    start_date: DateType
    num_days: int
    regime: str
    version_number: int
    solver_status: str
    fairness_score: float | None
    notes: str | None
    is_published: bool
    published_by: str | None
    published_at: datetime | None
    assignment_count: int
    created_at: datetime


class PublishRosterRequest(BaseModel):
    published_by: str = Field(default="Supervisor", min_length=1, max_length=150)
    notes: str | None = None


def _to_summary(roster: Roster, version: RosterVersion) -> RosterVersionSummaryOut:
    return RosterVersionSummaryOut(
        id=version.id,
        roster_id=roster.id,
        roster_name=roster.name,
        start_date=roster.start_date,
        num_days=roster.num_days,
        regime=roster.regime,
        version_number=version.version_number,
        solver_status=version.solver_status,
        fairness_score=version.fairness_score,
        notes=version.notes,
        is_published=version.is_published,
        published_by=version.published_by,
        published_at=version.published_at,
        assignment_count=len(version.assignments),
        created_at=version.created_at,
    )


@router.post("", response_model=RosterVersionSummaryOut, status_code=status.HTTP_201_CREATED)
def save_roster_version(
    payload: SaveRosterVersionRequest,
    session: Session = Depends(get_db_session),
) -> RosterVersionSummaryOut:
    """Persist a generated or repaired roster snapshot as an immutable version."""
    roster: Roster | None = None
    if payload.roster_id is not None:
        roster = session.scalar(
            select(Roster)
            .where(Roster.id == payload.roster_id)
            .options(selectinload(Roster.versions))
        )
        if roster is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Roster id={payload.roster_id} not found.",
            )

    if roster is None:
        roster = Roster(
            name=payload.name,
            start_date=payload.start_date,
            num_days=payload.num_days,
            regime=payload.regime,
            rule_pack_version=payload.rule_pack_version,
            status=RosterStatus.DRAFT.value,
        )
        session.add(roster)
        session.flush()
        next_version_num = 1
    else:
        existing_nums = [v.version_number for v in roster.versions]
        next_version_num = (max(existing_nums) + 1) if existing_nums else 1

    version = RosterVersion(
        roster_id=roster.id,
        version_number=next_version_num,
        solver_status=payload.solver_status,
        fairness_score=payload.fairness_score,
        notes=payload.notes,
        is_published=False,
    )
    session.add(version)
    session.flush()

    for item in payload.assignments:
        session.add(
            RosterAssignment(
                roster_version_id=version.id,
                work_date=item.date,
                shift_type_id=item.shift_type_id,
                staff_id=item.staff_id,
                net_minutes=item.net_minutes,
                is_night=item.is_night,
                is_locked=item.is_locked,
                diff_status=item.diff_status,
            )
        )

    session.commit()
    saved_version = session.scalar(
        select(RosterVersion)
        .where(RosterVersion.id == version.id)
        .options(selectinload(RosterVersion.assignments))
    )
    assert saved_version is not None
    return _to_summary(roster, saved_version)


@router.get("", response_model=list[RosterVersionSummaryOut])
def list_roster_versions(
    roster_id: int | None = None,
    session: Session = Depends(get_db_session),
) -> list[RosterVersionSummaryOut]:
    """List persisted roster version history ordered newest first."""
    stmt = (
        select(RosterVersion)
        .options(
            selectinload(RosterVersion.roster),
            selectinload(RosterVersion.assignments),
        )
        .order_by(RosterVersion.id.desc())
    )
    if roster_id is not None:
        stmt = stmt.where(RosterVersion.roster_id == roster_id)

    versions = session.scalars(stmt).all()
    return [_to_summary(v.roster, v) for v in versions if v.roster is not None]


@router.post("/{version_id}/publish", response_model=RosterVersionSummaryOut)
def publish_roster_version(
    version_id: int,
    payload: PublishRosterRequest,
    session: Session = Depends(get_db_session),
) -> RosterVersionSummaryOut:
    """Publish a specific roster version and unpublish prior versions of the same roster."""
    version = session.scalar(
        select(RosterVersion)
        .where(RosterVersion.id == version_id)
        .options(
            selectinload(RosterVersion.roster).selectinload(Roster.versions),
            selectinload(RosterVersion.assignments),
        )
    )
    if version is None or version.roster is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"RosterVersion id={version_id} not found.",
        )

    roster = version.roster
    for sibling in roster.versions:
        sibling.is_published = sibling.id == version.id

    version.is_published = True
    version.published_by = payload.published_by
    version.published_at = datetime.now(timezone.utc)
    if payload.notes:
        version.notes = payload.notes
    roster.status = RosterStatus.PUBLISHED.value

    session.commit()
    session.refresh(version)
    return _to_summary(roster, version)


def _load_version_for_export(version_id: int, session: Session) -> tuple[Roster, RosterVersion]:
    version = session.scalar(
        select(RosterVersion)
        .where(RosterVersion.id == version_id)
        .options(
            selectinload(RosterVersion.roster),
            selectinload(RosterVersion.assignments).selectinload(RosterAssignment.staff),
            selectinload(RosterVersion.assignments).selectinload(RosterAssignment.shift_type),
        )
    )
    if version is None or version.roster is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"RosterVersion id={version_id} not found.",
        )
    return version.roster, version


@router.get("/{version_id}/export/xlsx")
def download_roster_excel(
    version_id: int,
    session: Session = Depends(get_db_session),
) -> Response:
    """Export a persisted roster version as a styled Excel (.xlsx) workbook."""
    roster, version = _load_version_for_export(version_id, session)
    xlsx_bytes = export_roster_version_xlsx(roster, version)
    filename = f"shiftcore-roster-v{version.version_number}-{roster.start_date.isoformat()}.xlsx"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{version_id}/export/pdf")
def download_roster_pdf(
    version_id: int,
    session: Session = Depends(get_db_session),
) -> Response:
    """Export a persisted roster version as a styled landscape PDF report."""
    roster, version = _load_version_for_export(version_id, session)
    pdf_bytes = export_roster_version_pdf(roster, version)
    filename = f"shiftcore-roster-v{version.version_number}-{roster.start_date.isoformat()}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
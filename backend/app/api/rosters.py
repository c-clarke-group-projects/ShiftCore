from datetime import datetime, timezone
from wsgiref import headers

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.models import Roster, RosterVersion
from app.schemas.rosters import RosterPublishRequest
from io import BytesIO
from openpyxl.utils import get_column_letter

from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape, A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

router = APIRouter(prefix="/api/rosters", tags=["rosters"])

@router.post(
    "/{roster_id}/versions/{version_id}/publish",
    status_code=status.HTTP_200_OK,
)
def publish_roster_version(
    roster_id: int,
    version_id: int,
    payload: RosterPublishRequest,
    session: Session = Depends(get_db_session),
) -> dict:
    roster = session.get(Roster, roster_id)

    if roster is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster not found",
        )

    version = session.get(RosterVersion, version_id)

    if version is None or version.roster_id != roster_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster version not found",
        )

    if version.is_published:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Roster version is already published",
        )

    if not version.assignments:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Cannot publish a roster version without assignments",
        )

    version.is_published = True
    version.published_by = payload.published_by
    version.published_at = datetime.now(timezone.utc)
    roster.status = "PUBLISHED"

    session.commit()
    session.refresh(version)

    return {
        "message": "Roster version published successfully",
        "roster_id": roster.id,
        "version_id": version.id,
        "version_number": version.version_number,
        "is_published": version.is_published,
        "published_by": version.published_by,
        "published_at": version.published_at,
    }
@router.get("/{roster_id}/versions")
def list_roster_versions(
    roster_id: int,
    session: Session = Depends(get_db_session),
) -> list[dict]:
    roster = session.get(Roster, roster_id)

    if roster is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster not found",
        )

    versions = session.scalars(
        select(RosterVersion)
        .where(RosterVersion.roster_id == roster_id)
        .order_by(RosterVersion.version_number.desc())
    ).all()

    return [
        {
            "id": version.id,
            "roster_id": version.roster_id,
            "version_number": version.version_number,
            "solver_status": version.solver_status,
            "fairness_score": version.fairness_score,
            "notes": version.notes,
            "is_published": version.is_published,
            "published_by": version.published_by,
            "published_at": version.published_at,
            "created_at": version.created_at,
            "assignment_count": len(version.assignments),
        }
        for version in versions
    ]
@router.get("/{roster_id}/versions/{version_id}/export/excel")
def export_roster_excel(
    roster_id: int,
    version_id: int,
    session: Session = Depends(get_db_session),
):
    roster = session.get(Roster, roster_id)

    if roster is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster not found",
        )

    version = session.get(RosterVersion, version_id)

    if version is None or version.roster_id != roster_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster version not found",
        )

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Roster Schedule"

    worksheet.merge_cells("A1:J1")
    worksheet["A1"] = f"{roster.name} - Version {version.version_number}"
    worksheet["A1"].font = Font(
        bold=True,
        size=16,
        color="FFFFFF",
    )
    worksheet["A1"].fill = PatternFill(
        "solid",
        fgColor="064B30",
    )
    worksheet["A1"].alignment = Alignment(horizontal="center")

    headers = [
        "Date",
        "Staff ID",
        "Shift",
        "Start Time",
        "End Time",
        "Break (min)",
        "Net Minutes",
        "Night Shift",
        "Locked",
        "Diff Status",
    ]

    worksheet.append([""] * len(headers))
    worksheet.append(headers)

    for cell in worksheet[3]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="079447")
        cell.alignment = Alignment(horizontal="center")

    assignments = sorted(
        version.assignments,
        key=lambda item: (item.work_date, item.staff_id),
    )

    for assignment in assignments:
        shift = assignment.shift_type

        worksheet.append([
            assignment.work_date,
            assignment.staff_id,
            shift.name,
            shift.start_time.strftime("%H:%M"),
            shift.end_time.strftime("%H:%M"),
            shift.break_minutes,
            assignment.net_minutes,
            "Yes" if assignment.is_night else "No",
            "Yes" if assignment.is_locked else "No",
            assignment.diff_status,
        ])

    column_widths = [15, 12, 20, 15, 15, 15, 15, 15, 12, 18]

    for index, width in enumerate(column_widths, start=1):
        column_letter = get_column_letter(index)
        worksheet.column_dimensions[column_letter].width = width

    worksheet.freeze_panes = "A4"
    worksheet.auto_filter.ref = f"A3:J{worksheet.max_row}"

    output = BytesIO()
    workbook.save(output)
    output.seek(0)

    return StreamingResponse(
        output,
        media_type=(
            "application/vnd.openxmlformats-officedocument."
            "spreadsheetml.sheet"
        ),
        headers={
            "Content-Disposition": (
                f'attachment; filename="roster-{roster_id}-'
                f'v{version.version_number}.xlsx"'
            )
        },
    )
@router.get("/{roster_id}/versions/{version_id}/export/pdf")
def export_roster_pdf(
    roster_id: int,
    version_id: int,
    session: Session = Depends(get_db_session),
):
    roster = session.get(Roster, roster_id)

    if roster is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster not found",
        )

    version = session.get(RosterVersion, version_id)

    if version is None or version.roster_id != roster_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster version not found",
        )

    output = BytesIO()

    document = SimpleDocTemplate(
        output,
        pagesize=landscape(A4),
        rightMargin=10 * mm,
        leftMargin=10 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )

    styles = getSampleStyleSheet()

    elements = [
        Paragraph(
            f"{roster.name} - Version {version.version_number}",
            styles["Title"],
        ),
        Spacer(1, 8 * mm),
        Paragraph(
            f"Solver Status: {version.solver_status} | "
            f"Published: {'Yes' if version.is_published else 'No'}",
            styles["Normal"],
        ),
        Spacer(1, 5 * mm),
    ]

    data = [[
        "Date",
        "Staff ID",
        "Shift",
        "Start",
        "End",
        "Break",
        "Net Min",
        "Night",
        "Locked",
    ]]

    assignments = sorted(
        version.assignments,
        key=lambda item: (item.work_date, item.staff_id),
    )

    for assignment in assignments:
        shift = assignment.shift_type

        data.append([
            assignment.work_date.strftime("%Y-%m-%d"),
            str(assignment.staff_id),
            shift.name,
            shift.start_time.strftime("%H:%M"),
            shift.end_time.strftime("%H:%M"),
            str(shift.break_minutes),
            str(assignment.net_minutes),
            "Yes" if assignment.is_night else "No",
            "Yes" if assignment.is_locked else "No",
        ])

    table = Table(
        data,
        repeatRows=1,
        colWidths=[
            24 * mm,
            18 * mm,
            35 * mm,
            17 * mm,
            17 * mm,
            18 * mm,
            20 * mm,
            15 * mm,
            15 * mm,
        ],
    )

    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#064B30")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#E9F7EF")),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))

    elements.append(table)

    document.build(elements)
    output.seek(0)

    return StreamingResponse(
        output,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="roster-{roster_id}-'
                f'v{version.version_number}.pdf"'
            )
        },
    )

"""Styled Excel (.xlsx) and PDF (.pdf) exporter for persisted ShiftCore roster versions."""

from collections import defaultdict
from datetime import timedelta
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models import Roster, RosterVersion


def _build_matrix_rows(roster: Roster, version: RosterVersion) -> tuple[list[str], list[list[str]]]:
    days = [roster.start_date + timedelta(days=offset) for offset in range(roster.num_days)]
    day_strs = [d.isoformat() for d in days]
    headers = ["Emp Code", "Staff Name"] + [d.strftime("%a %b %d") for d in days] + ["Total Hrs"]

    by_staff: dict[int, dict] = {}
    for a in version.assignments:
        code = a.staff.employee_code if a.staff else f"EMP-{a.staff_id}"
        name = a.staff.full_name if a.staff else f"Staff #{a.staff_id}"
        shift_label = a.shift_type.name if a.shift_type else f"Shift #{a.shift_type_id}"
        entry = by_staff.setdefault(
            a.staff_id,
            {"code": code, "name": name, "cells": defaultdict(list), "minutes": 0},
        )
        entry["cells"][a.work_date.isoformat()].append(shift_label)
        entry["minutes"] += a.net_minutes

    rows: list[list[str]] = []
    for _, info in sorted(by_staff.items(), key=lambda kv: kv[1]["code"]):
        row = [info["code"], info["name"]]
        for d_str in day_strs:
            shifts = info["cells"].get(d_str)
            row.append(", ".join(shifts) if shifts else "OFF")
        row.append(f"{info['minutes'] / 60:.1f}h")
        rows.append(row)

    return headers, rows


def export_roster_version_xlsx(roster: Roster, version: RosterVersion) -> bytes:
    """Render a styled openpyxl Excel workbook with Schedule Matrix and Assignment Log tabs."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Schedule Matrix"

    title_font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    body_font = Font(name="Calibri", size=10, color="0F172A")
    title_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    header_fill = PatternFill(start_color="0F766E", end_color="0F766E", fill_type="solid")
    off_fill = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")
    shift_fill = PatternFill(start_color="CCFBF1", end_color="CCFBF1", fill_type="solid")
    thin_side = Side(style="thin", color="CBD5E1")
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    headers, matrix_rows = _build_matrix_rows(roster, version)
    last_col = len(headers)

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=last_col)
    status_tag = "PUBLISHED" if version.is_published else "DRAFT"
    ws.cell(
        row=1,
        column=1,
        value=(
            f"ShiftCore Roster: {roster.name} (v{version.version_number} • {status_tag}) | "
            f"{roster.regime} • {roster.rule_pack_version}"
        ),
    )
    ws.cell(row=1, column=1).font = title_font
    ws.cell(row=1, column=1).fill = title_fill
    ws.cell(row=1, column=1).alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 28

    header_row_idx = 3
    for col_idx, text in enumerate(headers, start=1):
        cell = ws.cell(row=header_row_idx, column=col_idx, value=text)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = cell_border
    ws.row_dimensions[header_row_idx].height = 22

    for r_offset, row_vals in enumerate(matrix_rows, start=1):
        r_idx = header_row_idx + r_offset
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws.cell(row=r_idx, column=c_idx, value=val)
            cell.font = body_font
            cell.border = cell_border
            if 3 <= c_idx < last_col:
                cell.alignment = Alignment(horizontal="center", vertical="center")
                cell.fill = off_fill if val == "OFF" else shift_fill
            elif c_idx == last_col:
                cell.alignment = Alignment(horizontal="right", vertical="center")
                cell.font = Font(name="Calibri", size=10, bold=True, color="0F172A")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    for col_idx in range(1, last_col + 1):
        ws.column_dimensions[get_column_letter(col_idx)].width = 16
    ws.column_dimensions["A"].width = 13
    ws.column_dimensions["B"].width = 24

    # Sheet 2: Detailed Assignment Log
    ws_log = wb.create_sheet(title="Assignments Log")
    log_headers = ["Date", "Employee Code", "Staff Name", "Shift", "Net Hours", "Night", "Locked", "Diff"]
    for idx, h in enumerate(log_headers, start=1):
        c = ws_log.cell(row=1, column=idx, value=h)
        c.font = header_font
        c.fill = header_fill
        c.border = cell_border

    for r_idx, a in enumerate(
        sorted(version.assignments, key=lambda x: (x.work_date, x.shift_type_id, x.staff_id)),
        start=2,
    ):
        vals = [
            a.work_date.isoformat(),
            a.staff.employee_code if a.staff else str(a.staff_id),
            a.staff.full_name if a.staff else f"Staff #{a.staff_id}",
            a.shift_type.name if a.shift_type else f"Shift #{a.shift_type_id}",
            round(a.net_minutes / 60.0, 2),
            "Yes" if a.is_night else "No",
            "Yes" if a.is_locked else "No",
            a.diff_status,
        ]
        for c_idx, v in enumerate(vals, start=1):
            c = ws_log.cell(row=r_idx, column=c_idx, value=v)
            c.font = body_font
            c.border = cell_border

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_roster_version_pdf(roster: Roster, version: RosterVersion) -> bytes:
    """Render a landscape A4 PDF schedule report using ReportLab."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=24,
        rightMargin=24,
        topMargin=24,
        bottomMargin=24,
    )
    styles = getSampleStyleSheet()
    status_tag = "PUBLISHED" if version.is_published else "DRAFT"

    elements = [
        Paragraph(
            f"<b>ShiftCore Roster Schedule — {roster.name} (v{version.version_number} • {status_tag})</b>",
            styles["Title"],
        ),
        Paragraph(
            f"Start Date: {roster.start_date.isoformat()} | Horizon: {roster.num_days} days | "
            f"Regime: {roster.regime} | Rule Pack: {roster.rule_pack_version}",
            styles["Normal"],
        ),
        Spacer(1, 12),
    ]

    headers, matrix_rows = _build_matrix_rows(roster, version)
    table_data = [headers] + matrix_rows

    tbl = Table(table_data, repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F766E")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (2, 0), (-2, -1), "CENTER"),
                ("ALIGN", (-1, 0), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(tbl)
    doc.build(elements)
    return buf.getvalue()
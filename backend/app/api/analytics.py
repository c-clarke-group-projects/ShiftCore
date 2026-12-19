"""[SC-305] Workforce fairness, Sri Lanka LKR overtime/holiday cost, and statutory compliance analytics API."""

from datetime import date as DateType, timedelta

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db_session
from app.models import Roster, RosterAssignment, RosterVersion, Staff
from app.services.cost_estimator import CostAssignmentInput, CostEstimateRequest, estimate_roster_cost
from app.services.independent_validator import (
    IndependentValidationRequest,
    ValidatorAssignmentItem,
    audit_roster_independently,
)

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


class StaffAnalyticsRow(BaseModel):
    staff_id: int
    employee_code: str
    staff_name: str
    role_title: str
    total_shifts: int
    night_shifts: int
    weekend_shifts: int
    regular_hours: float
    overtime_hours: float
    weekly_holiday_hours: float
    poya_holiday_hours: float
    total_cost_lkr: float


class VersionComplianceRow(BaseModel):
    version_id: int
    roster_id: int
    roster_name: str
    version_number: int
    regime: str
    is_published: bool
    total_assignments: int
    is_compliant: bool
    violation_count: int


class AnalyticsSummaryResponse(BaseModel):
    active_staff_count: int
    total_saved_versions: int
    published_versions_count: int
    analyzed_version_id: int | None
    analyzed_roster_name: str | None
    analyzed_version_number: int | None
    analyzed_regime: str | None
    analyzed_is_published: bool
    fairness_score: float
    night_shift_spread: int
    weekend_shift_spread: int
    total_regular_hours: float
    total_overtime_hours: float
    total_weekly_holiday_hours: float
    total_poya_holiday_hours: float
    grand_total_cost_lkr: float
    overtime_cost_lkr: float
    holiday_premium_lkr: float
    night_allowance_lkr: float
    compliance_valid: bool
    compliance_violation_count: int
    staff_analytics: list[StaffAnalyticsRow]
    version_history_audit: list[VersionComplianceRow]


@router.get("/summary", response_model=AnalyticsSummaryResponse)
def get_workforce_analytics_summary(
    version_id: int | None = Query(default=None, description="Specific RosterVersion ID; defaults to latest published or latest saved version."),
    session: Session = Depends(get_db_session),
) -> AnalyticsSummaryResponse:
    """Aggregate fairness distribution, LKR overtime/Sunday/Poya cost, and compliance audit metrics."""
    active_staff = session.scalars(
        select(Staff).where(Staff.is_active.is_(True)).order_by(Staff.employee_code)
    ).all()
    staff_map = {s.id: s for s in active_staff}

    all_versions = session.scalars(
        select(RosterVersion)
        .options(
            selectinload(RosterVersion.roster),
            selectinload(RosterVersion.assignments).selectinload(RosterAssignment.staff),
        )
        .order_by(RosterVersion.id.desc())
    ).all()

    published_versions = [v for v in all_versions if v.is_published]

    target_version: RosterVersion | None = None
    if version_id is not None:
        target_version = next((v for v in all_versions if v.id == version_id), None)
    if target_version is None:
        target_version = published_versions[0] if published_versions else (all_versions[0] if all_versions else None)

    version_audit_rows: list[VersionComplianceRow] = []
    for v in all_versions[:10]:
        r = v.roster
        if r is None:
            continue
        val_req = IndependentValidationRequest(
            start_date=r.start_date,
            num_days=r.num_days,
            regime=r.regime,
            assignments=[
                ValidatorAssignmentItem(
                    date=a.work_date,
                    shift_type_id=a.shift_type_id,
                    staff_id=a.staff_id,
                )
                for a in v.assignments
            ],
            check_coverage=True,
            check_approved_leaves=True,
        )
        audit_res = audit_roster_independently(val_req, session)
        version_audit_rows.append(
            VersionComplianceRow(
                version_id=v.id,
                roster_id=r.id,
                roster_name=r.name,
                version_number=v.version_number,
                regime=r.regime,
                is_published=v.is_published,
                total_assignments=len(v.assignments),
                is_compliant=audit_res.valid,
                violation_count=audit_res.violation_count,
            )
        )

    if target_version is None or target_version.roster is None:
        return AnalyticsSummaryResponse(
            active_staff_count=len(active_staff),
            total_saved_versions=len(all_versions),
            published_versions_count=len(published_versions),
            analyzed_version_id=None,
            analyzed_roster_name=None,
            analyzed_version_number=None,
            analyzed_regime=None,
            analyzed_is_published=False,
            fairness_score=100.0,
            night_shift_spread=0,
            weekend_shift_spread=0,
            total_regular_hours=0.0,
            total_overtime_hours=0.0,
            total_weekly_holiday_hours=0.0,
            total_poya_holiday_hours=0.0,
            grand_total_cost_lkr=0.0,
            overtime_cost_lkr=0.0,
            holiday_premium_lkr=0.0,
            night_allowance_lkr=0.0,
            compliance_valid=True,
            compliance_violation_count=0,
            staff_analytics=[],
            version_history_audit=version_audit_rows,
        )

    roster: Roster = target_version.roster
    cost_inputs = [
        CostAssignmentInput(
            date=a.work_date,
            staff_id=a.staff_id,
            staff_name=a.staff.full_name if a.staff else f"Staff #{a.staff_id}",
            net_minutes=a.net_minutes,
            is_night=a.is_night,
            hourly_rate=(a.staff.hourly_rate if a.staff and a.staff.hourly_rate else 650.0),
        )
        for a in target_version.assignments
    ]
    cost_res = estimate_roster_cost(
        CostEstimateRequest(regime=roster.regime, assignments=cost_inputs)
    )
    cost_by_staff = {row.staff_id: row for row in cost_res.staff_breakdown}

    target_audit = next(
        (row for row in version_audit_rows if row.version_id == target_version.id),
        None,
    )
    if target_audit is None:
        val_res = audit_roster_independently(
            IndependentValidationRequest(
                start_date=roster.start_date,
                num_days=roster.num_days,
                regime=roster.regime,
                assignments=[
                    ValidatorAssignmentItem(
                        date=a.work_date,
                        shift_type_id=a.shift_type_id,
                        staff_id=a.staff_id,
                    )
                    for a in target_version.assignments
                ],
            ),
            session,
        )
        comp_valid = val_res.valid
        comp_violations = val_res.violation_count
    else:
        comp_valid = target_audit.is_compliant
        comp_violations = target_audit.violation_count

    shift_counts: dict[int, int] = {s.id: 0 for s in active_staff}
    night_counts: dict[int, int] = {s.id: 0 for s in active_staff}
    weekend_counts: dict[int, int] = {s.id: 0 for s in active_staff}

    for a in target_version.assignments:
        shift_counts[a.staff_id] = shift_counts.get(a.staff_id, 0) + 1
        if a.is_night:
            night_counts[a.staff_id] = night_counts.get(a.staff_id, 0) + 1
        if a.work_date.weekday() in (5, 6):
            weekend_counts[a.staff_id] = weekend_counts.get(a.staff_id, 0) + 1

    night_spread = (max(night_counts.values()) - min(night_counts.values())) if night_counts else 0
    wknd_spread = (max(weekend_counts.values()) - min(weekend_counts.values())) if weekend_counts else 0
    fairness_score = round(max(0.0, min(100.0, 100.0 - (night_spread * 8.0) - (wknd_spread * 8.0))), 1)

    all_staff_ids = sorted(set(staff_map.keys()) | set(shift_counts.keys()))
    staff_rows: list[StaffAnalyticsRow] = []
    for sid in all_staff_ids:
        emp = staff_map.get(sid)
        c_row = cost_by_staff.get(sid)
        staff_rows.append(
            StaffAnalyticsRow(
                staff_id=sid,
                employee_code=emp.employee_code if emp else f"EMP-{sid}",
                staff_name=emp.full_name if emp else (c_row.staff_name if c_row else f"Staff #{sid}"),
                role_title=emp.role_title if emp else "Staff",
                total_shifts=shift_counts.get(sid, 0),
                night_shifts=night_counts.get(sid, 0),
                weekend_shifts=weekend_counts.get(sid, 0),
                regular_hours=c_row.regular_hours if c_row else 0.0,
                overtime_hours=c_row.overtime_hours if c_row else 0.0,
                weekly_holiday_hours=c_row.weekly_holiday_hours if c_row else 0.0,
                poya_holiday_hours=c_row.poya_holiday_hours if c_row else 0.0,
                total_cost_lkr=c_row.total_cost_lkr if c_row else 0.0,
            )
        )

    return AnalyticsSummaryResponse(
        active_staff_count=len(active_staff),
        total_saved_versions=len(all_versions),
        published_versions_count=len(published_versions),
        analyzed_version_id=target_version.id,
        analyzed_roster_name=roster.name,
        analyzed_version_number=target_version.version_number,
        analyzed_regime=roster.regime,
        analyzed_is_published=target_version.is_published,
        fairness_score=fairness_score,
        night_shift_spread=night_spread,
        weekend_shift_spread=wknd_spread,
        total_regular_hours=cost_res.total_regular_hours,
        total_overtime_hours=cost_res.total_overtime_hours,
        total_weekly_holiday_hours=cost_res.total_weekly_holiday_hours,
        total_poya_holiday_hours=cost_res.total_poya_holiday_hours,
        grand_total_cost_lkr=cost_res.grand_total_lkr,
        overtime_cost_lkr=cost_res.total_overtime_cost_lkr,
        holiday_premium_lkr=cost_res.total_holiday_premium_lkr,
        night_allowance_lkr=cost_res.total_night_allowance_lkr,
        compliance_valid=comp_valid,
        compliance_violation_count=comp_violations,
        staff_analytics=staff_rows,
        version_history_audit=version_audit_rows,
    )

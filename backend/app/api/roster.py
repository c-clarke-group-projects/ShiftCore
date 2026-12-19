"""FastAPI roster generation, fairness optimization, locking, override, repair, and background solver jobs."""

from datetime import date as DateType, timedelta
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from ortools.sat.python import cp_model
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import SessionLocal, get_db_session
from app.models import (
    CoverageRequirement,
    LeaveRequest,
    LeaveStatus,
    ShiftType,
    Staff,
    StaffSkill,
)
from app.rules.loader import get_regime_rules

router = APIRouter(prefix="/api/rosters", tags=["roster solver"])


class LockedAssignmentInput(BaseModel):
    date: DateType
    shift_type_id: int
    staff_id: int


class StaffPreferenceInput(BaseModel):
    staff_id: int
    preferred_shift_type_ids: list[int] = Field(default_factory=list)
    avoid_dates: list[DateType] = Field(default_factory=list)


class FairnessWeights(BaseModel):
    night_balance_weight: int = Field(default=30, ge=0, le=200)
    weekend_balance_weight: int = Field(default=25, ge=0, le=200)
    overtime_balance_weight: int = Field(default=20, ge=0, le=200)
    preference_weight: int = Field(default=15, ge=0, le=200)


class FairnessMetrics(BaseModel):
    overall_score: float
    night_min: int
    night_max: int
    weekend_min: int
    weekend_max: int
    overtime_min_minutes: int
    overtime_max_minutes: int
    preference_match_rate: float


class DiagnosticItem(BaseModel):
    """[SC-302] Structured root-cause diagnostic item with actionable fix suggestion."""

    rule_code: str
    severity: Literal["ERROR", "WARNING"] = "ERROR"
    affected_date: str | None = None
    shift_name: str | None = None
    deficit_count: int = 0
    summary: str
    suggested_action: str


class RosterGenerateRequest(BaseModel):
    start_date: DateType
    num_days: int = Field(default=7, ge=1, le=31)
    regime: Literal["shop_and_office", "factories_ordinance"] = "shop_and_office"
    time_limit_seconds: float = Field(default=5.0, gt=0.1, le=30.0)
    locked_assignments: list[LockedAssignmentInput] = Field(default_factory=list)
    preferences: list[StaffPreferenceInput] = Field(default_factory=list)
    fairness_weights: FairnessWeights = Field(default_factory=FairnessWeights)


class AssignmentItem(BaseModel):
    date: str
    shift_type_id: int
    shift_name: str
    staff_id: int
    employee_code: str
    staff_name: str
    net_minutes: int
    is_night: bool
    is_locked: bool = False
    diff_status: Literal["UNCHANGED", "REASSIGNED", "ADDED"] = "UNCHANGED"


class RosterGenerateResponse(BaseModel):
    status: Literal["OPTIMAL", "FEASIBLE", "INFEASIBLE"]
    rule_pack_version: str
    regime: str
    total_assignments: int
    assignments: list[AssignmentItem]
    fairness: FairnessMetrics | None = None
    diagnostics: list[str]
    structured_diagnostics: list[DiagnosticItem] = Field(default_factory=list)


class RosterJobStatusResponse(BaseModel):
    job_id: str
    status: Literal["PENDING", "RUNNING", "COMPLETED", "FAILED"]
    time_limit_seconds: float
    result: RosterGenerateResponse | None = None
    error: str | None = None


_SOLVER_JOBS: dict[str, RosterJobStatusResponse] = {}


class ManualOverrideRequest(BaseModel):
    start_date: DateType
    num_days: int = Field(default=7, ge=1, le=31)
    regime: Literal["shop_and_office", "factories_ordinance"] = "shop_and_office"
    assignments: list[AssignmentItem]
    target_date: DateType
    target_staff_id: int
    new_shift_type_id: int | None = Field(
        default=None,
        description="ShiftType ID to assign on target_date, or None to clear the staff member's shift.",
    )
    is_locked: bool = Field(
        default=True,
        description="Whether the overridden (or existing) assignment should be marked as locked.",
    )


class ManualOverrideResponse(BaseModel):
    rule_pack_version: str
    regime: str
    is_compliant: bool
    total_assignments: int
    assignments: list[AssignmentItem]
    applied_override: AssignmentItem | None
    warnings: list[str]


class AbsenceEntry(BaseModel):
    staff_id: int
    date: DateType | None = Field(
        default=None,
        description="Specific absent date; if omitted, staff member is unavailable for the full roster window.",
    )


class RosterRepairRequest(BaseModel):
    start_date: DateType
    num_days: int = Field(default=7, ge=1, le=31)
    regime: Literal["shop_and_office", "factories_ordinance"] = "shop_and_office"
    time_limit_seconds: float = Field(default=5.0, gt=0.1, le=30.0)
    existing_assignments: list[AssignmentItem]
    absences: list[AbsenceEntry] = Field(default_factory=list)
    locked_assignments: list[LockedAssignmentInput] = Field(default_factory=list)


class RosterRepairResponse(BaseModel):
    status: Literal["OPTIMAL", "FEASIBLE", "INFEASIBLE"]
    rule_pack_version: str
    regime: str
    total_assignments: int
    unchanged_count: int
    changed_count: int
    removed_assignments: list[AssignmentItem]
    assignments: list[AssignmentItem]
    diagnostics: list[str]
    structured_diagnostics: list[DiagnosticItem] = Field(default_factory=list)


def _net_shift_minutes(shift: ShiftType) -> int:
    start_m = shift.start_time.hour * 60 + shift.start_time.minute
    end_m = shift.end_time.hour * 60 + shift.end_time.minute
    if end_m <= start_m:
        end_m += 24 * 60
    return max(0, (end_m - start_m) - shift.break_minutes)


def _shifts_violate_rest(prev_shift: ShiftType, next_shift: ShiftType, min_rest_minutes: int) -> bool:
    prev_start = prev_shift.start_time.hour * 60 + prev_shift.start_time.minute
    prev_end = prev_shift.end_time.hour * 60 + prev_shift.end_time.minute
    if prev_end <= prev_start:
        prev_end += 24 * 60
    next_start = 24 * 60 + (next_shift.start_time.hour * 60 + next_shift.start_time.minute)
    return (next_start - prev_end) < min_rest_minutes


def _approved_leave_blocks(
    session: Session,
    days: list[DateType],
    day_index_map: dict[DateType, int],
) -> set[tuple[int, int]]:
    """[SC-203] Fetch all approved leave/medical/unavailability blocks overlapping the roster window."""
    if not days:
        return set()
    rows = session.scalars(
        select(LeaveRequest).where(
            LeaveRequest.status == LeaveStatus.APPROVED.value,
            LeaveRequest.start_date <= days[-1],
            LeaveRequest.end_date >= days[0],
        )
    ).all()
    blocked: set[tuple[int, int]] = set()
    for lv in rows:
        cur = max(lv.start_date, days[0])
        end = min(lv.end_date, days[-1])
        while cur <= end:
            if cur in day_index_map:
                blocked.add((lv.staff_id, day_index_map[cur]))
            cur += timedelta(days=1)
    return blocked


def _analyze_infeasibility_root_causes(
    staff_list: list[Staff],
    shift_types: list[ShiftType],
    days: list[DateType],
    rules: dict,
    blocked_staff_days: set[tuple[int, int]],
    shift_net_map: dict[int, int],
) -> tuple[list[str], list[DiagnosticItem]]:
    """[SC-302] Pinpoint exact skill deficits, daily headcount shortages, rest bottlenecks, and capacity gaps."""
    findings: list[DiagnosticItem] = []

    daily_required_headcount = sum(
        st.coverage_requirement.required_staff
        for st in shift_types
        if st.coverage_requirement is not None
    )
    daily_required_minutes = sum(
        (st.coverage_requirement.required_staff * shift_net_map[st.id])
        for st in shift_types
        if st.coverage_requirement is not None
    )

    for d_idx, current_day in enumerate(days):
        d_str = current_day.isoformat()
        available_staff = [emp for emp in staff_list if (emp.id, d_idx) not in blocked_staff_days]

        if len(available_staff) < daily_required_headcount:
            deficit = daily_required_headcount - len(available_staff)
            findings.append(
                DiagnosticItem(
                    rule_code="SL-COV-01",
                    severity="ERROR",
                    affected_date=d_str,
                    shift_name="All Shifts",
                    deficit_count=deficit,
                    summary=(
                        f"Headcount shortage on {d_str}: {len(available_staff)} available staff vs. "
                        f"{daily_required_headcount} required across shifts (deficit: {deficit})."
                    ),
                    suggested_action=(
                        f"Reduce shift headcount by {deficit} on {d_str} or activate {deficit} additional staff."
                    ),
                )
            )

        for st in shift_types:
            cov = st.coverage_requirement
            if cov is None:
                continue
            for req_skill in cov.skill_requirements:
                target = req_skill.skill_name.strip().lower()
                qualified_avail = [
                    emp
                    for emp in available_staff
                    if any(ss.skill and ss.skill.name.strip().lower() == target for ss in emp.skills)
                ]
                if len(qualified_avail) < req_skill.required_count:
                    deficit = req_skill.required_count - len(qualified_avail)
                    findings.append(
                        DiagnosticItem(
                            rule_code="SL-SKILL-01",
                            severity="ERROR",
                            affected_date=d_str,
                            shift_name=st.name,
                            deficit_count=deficit,
                            summary=(
                                f"Skill shortage on {d_str} for '{st.name}': requires {req_skill.required_count} "
                                f"'{req_skill.skill_name}' staff, only {len(qualified_avail)} available."
                            ),
                            suggested_action=(
                                f"Assign '{req_skill.skill_name}' skill to {deficit} available employee(s) or lower quota on {st.name}."
                            ),
                        )
                    )

    max_week_total = rules["max_weekly_regular_minutes"] + rules["max_weekly_overtime_minutes"]
    for week_start in range(0, len(days), 7):
        week_indices = list(range(week_start, min(week_start + 7, len(days))))
        week_label = days[week_start].isoformat()
        week_required_slots = daily_required_headcount * len(week_indices)
        max_avail_slots = sum(
            min(
                6 if len(week_indices) == 7 else len(week_indices),
                sum(1 for d_idx in week_indices if (emp.id, d_idx) not in blocked_staff_days),
            )
            for emp in staff_list
        )
        if max_avail_slots < week_required_slots:
            deficit = week_required_slots - max_avail_slots
            findings.append(
                DiagnosticItem(
                    rule_code="SL-HC-04",
                    severity="ERROR",
                    affected_date=week_label,
                    shift_name="Weekly Pool",
                    deficit_count=deficit,
                    summary=(
                        f"Weekly rest capacity shortfall in week of {week_label}: {week_required_slots} shift-slots needed "
                        f"but max {max_avail_slots} available after mandatory 1 weekly rest day (SL-HC-04)."
                    ),
                    suggested_action="Add relief staff or reduce daily coverage requirements.",
                )
            )

        week_required_mins = daily_required_minutes * len(week_indices)
        total_staff_cap_mins = sum(
            min(
                max_week_total,
                (emp.contract.max_weekly_hours * 60 + rules["max_weekly_overtime_minutes"])
                if emp.contract
                else max_week_total,
            )
            for emp in staff_list
        )
        if total_staff_cap_mins < week_required_mins:
            deficit_hrs = round((week_required_mins - total_staff_cap_mins) / 60.0, 1)
            findings.append(
                DiagnosticItem(
                    rule_code="SL-HC-02",
                    severity="ERROR",
                    affected_date=week_label,
                    shift_name="Weekly Hours",
                    deficit_count=max(1, int(deficit_hrs)),
                    summary=(
                        f"Weekly hours capacity deficit in week of {week_label}: {week_required_mins / 60:.1f}h required "
                        f"vs. {total_staff_cap_mins / 60:.1f}h statutory max ({rules['rule_pack_version']})."
                    ),
                    suggested_action=f"Increase staffing capacity by ~{deficit_hrs}h/week or switch regime if eligible.",
                )
            )

    min_rest = rules["min_rest_between_shifts_minutes"]
    has_tight_transition = any(
        _shifts_violate_rest(prev_st, next_st, min_rest)
        for prev_st in shift_types
        for next_st in shift_types
    )
    if not findings and has_tight_transition:
        findings.append(
            DiagnosticItem(
                rule_code="SL-HC-06",
                severity="ERROR",
                affected_date=days[0].isoformat() if days else None,
                shift_name="Shift Handover",
                deficit_count=1,
                summary=(
                    f"11-hour minimum rest conflict ({min_rest // 60}h required under SL-HC-06) prevents rotating the "
                    f"available {len(staff_list)} staff across consecutive late/night-to-morning shifts."
                ),
                suggested_action="Add at least 1 rotation relief employee or widen the gap between night end and morning start.",
            )
        )

    if not findings:
        findings.append(
            DiagnosticItem(
                rule_code="SL-SOLVER-01",
                severity="ERROR",
                affected_date=days[0].isoformat() if days else None,
                shift_name=None,
                deficit_count=1,
                summary=f"Combined statutory constraints under {rules['rule_pack_version']} could not be satisfied simultaneously.",
                suggested_action="Review locked assignments, approved leaves, and shift coverage quotas.",
            )
        )

    unique_findings: list[DiagnosticItem] = []
    seen_keys: set[tuple[str, str | None, str | None]] = set()
    for item in findings:
        key = (item.rule_code, item.affected_date, item.shift_name)
        if key not in seen_keys:
            seen_keys.add(key)
            unique_findings.append(item)
        if len(unique_findings) >= 8:
            break

    plain_messages = [
        f"[{item.rule_code}] {item.summary} -> Suggestion: {item.suggested_action}"
        for item in unique_findings
    ]
    return plain_messages, unique_findings


def _compute_fairness_metrics(
    assignments: list[AssignmentItem],
    staff_list: list[Staff],
    days: list[DateType],
    rules: dict,
    pref_map: dict[int, StaffPreferenceInput],
) -> FairnessMetrics:
    """Compute human-readable fairness breakdown and normalized 0-100 score."""
    if not staff_list:
        return FairnessMetrics(
            overall_score=100.0,
            night_min=0,
            night_max=0,
            weekend_min=0,
            weekend_max=0,
            overtime_min_minutes=0,
            overtime_max_minutes=0,
            preference_match_rate=100.0,
        )

    day_obj_map = {d.isoformat(): d for d in days}
    night_counts = {emp.id: 0 for emp in staff_list}
    weekend_counts = {emp.id: 0 for emp in staff_list}
    ot_minutes = {emp.id: 0 for emp in staff_list}

    reg_cap_map = {
        emp.id: (
            min(rules["max_weekly_regular_minutes"], emp.contract.max_weekly_hours * 60)
            if emp.contract
            else rules["max_weekly_regular_minutes"]
        )
        for emp in staff_list
    }

    for item in assignments:
        if item.staff_id not in night_counts:
            continue
        if item.is_night:
            night_counts[item.staff_id] += 1
        d_obj = day_obj_map.get(item.date)
        if d_obj is not None and d_obj.weekday() in (5, 6):
            weekend_counts[item.staff_id] += 1

    for week_start in range(0, len(days), 7):
        week_dates = {d.isoformat() for d in days[week_start : week_start + 7]}
        for emp in staff_list:
            wk_mins = sum(
                item.net_minutes
                for item in assignments
                if item.staff_id == emp.id and item.date in week_dates
            )
            ot_minutes[emp.id] += max(0, wk_mins - reg_cap_map[emp.id])

    night_min, night_max = min(night_counts.values()), max(night_counts.values())
    wknd_min, wknd_max = min(weekend_counts.values()), max(weekend_counts.values())
    ot_min, ot_max = min(ot_minutes.values()), max(ot_minutes.values())

    pref_checked = 0
    pref_matched = 0
    for item in assignments:
        pref = pref_map.get(item.staff_id)
        if pref is None:
            continue
        if pref.preferred_shift_type_ids:
            pref_checked += 1
            if item.shift_type_id in pref.preferred_shift_type_ids:
                pref_matched += 1
        if pref.avoid_dates:
            pref_checked += 1
            if item.date not in {d.isoformat() for d in pref.avoid_dates}:
                pref_matched += 1

    pref_rate = round((pref_matched / pref_checked) * 100.0, 1) if pref_checked > 0 else 100.0

    night_spread_pen = (night_max - night_min) * 8.0
    wknd_spread_pen = (wknd_max - wknd_min) * 8.0
    ot_spread_pen = ((ot_max - ot_min) / 60.0) * 3.0
    pref_pen = (100.0 - pref_rate) * 0.25
    overall = round(max(0.0, min(100.0, 100.0 - night_spread_pen - wknd_spread_pen - ot_spread_pen - pref_pen)), 1)

    return FairnessMetrics(
        overall_score=overall,
        night_min=night_min,
        night_max=night_max,
        weekend_min=wknd_min,
        weekend_max=wknd_max,
        overtime_min_minutes=ot_min,
        overtime_max_minutes=ot_max,
        preference_match_rate=pref_rate,
    )


def _add_statutory_constraints(
    model: cp_model.CpModel,
    x: dict[tuple[int, int, int], cp_model.IntVar],
    staff_list: list[Staff],
    shift_types: list[ShiftType],
    days: list[DateType],
    rules: dict,
    shift_net_map: dict[int, int],
) -> None:
    """Attach HC-1, HC-2, HC-3, SL-HC-02/03, SL-HC-04, and SL-HC-06 hard constraints to the CP-SAT model."""
    for emp in staff_list:
        for d_idx in range(len(days)):
            model.Add(sum(x[(emp.id, d_idx, st.id)] for st in shift_types) <= 1)

    for d_idx in range(len(days)):
        for st in shift_types:
            cov = st.coverage_requirement
            if cov is None:
                continue
            model.Add(sum(x[(emp.id, d_idx, st.id)] for emp in staff_list) >= cov.required_staff)

            for req_skill in cov.skill_requirements:
                target = req_skill.skill_name.strip().lower()
                qualified_staff = [
                    emp
                    for emp in staff_list
                    if any(ss.skill and ss.skill.name.strip().lower() == target for ss in emp.skills)
                ]
                model.Add(
                    sum(x[(emp.id, d_idx, st.id)] for emp in qualified_staff) >= req_skill.required_count
                )

    min_rest = rules["min_rest_between_shifts_minutes"]
    for emp in staff_list:
        for d_idx in range(len(days) - 1):
            for prev_st in shift_types:
                for next_st in shift_types:
                    if _shifts_violate_rest(prev_st, next_st, min_rest):
                        model.Add(x[(emp.id, d_idx, prev_st.id)] + x[(emp.id, d_idx + 1, next_st.id)] <= 1)

    max_week_total = rules["max_weekly_regular_minutes"] + rules["max_weekly_overtime_minutes"]
    for emp in staff_list:
        contract_cap = (
            (emp.contract.max_weekly_hours * 60 + rules["max_weekly_overtime_minutes"])
            if emp.contract
            else max_week_total
        )
        effective_weekly_cap = min(max_week_total, contract_cap)

        for week_start in range(0, len(days), 7):
            week_indices = list(range(week_start, min(week_start + 7, len(days))))
            model.Add(
                sum(
                    x[(emp.id, d_idx, st.id)] * shift_net_map[st.id]
                    for d_idx in week_indices
                    for st in shift_types
                )
                <= effective_weekly_cap
            )
            if len(week_indices) == 7:
                model.Add(
                    sum(x[(emp.id, d_idx, st.id)] for d_idx in week_indices for st in shift_types) <= 6
                )


def _solve_roster_sync(payload: RosterGenerateRequest, session: Session) -> RosterGenerateResponse:
    """Core synchronous CP-SAT roster solver shared by /generate and /jobs."""
    rules = get_regime_rules(regime=payload.regime)

    staff_list = session.scalars(
        select(Staff)
        .where(Staff.is_active.is_(True))
        .options(selectinload(Staff.contract), selectinload(Staff.skills).selectinload(StaffSkill.skill))
        .order_by(Staff.id)
    ).all()

    shift_types = session.scalars(
        select(ShiftType)
        .options(
            selectinload(ShiftType.coverage_requirement).selectinload(
                CoverageRequirement.skill_requirements
            )
        )
        .order_by(ShiftType.id)
    ).all()

    if not staff_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active staff found. Add staff members before generating a roster.",
        )
    if not shift_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shift types configured. Define shift types before generating a roster.",
        )

    days = [payload.start_date + timedelta(days=offset) for offset in range(payload.num_days)]
    day_index_map = {d: idx for idx, d in enumerate(days)}
    staff_id_set = {emp.id for emp in staff_list}
    shift_id_set = {st.id for st in shift_types}

    leave_blocks = _approved_leave_blocks(session, days, day_index_map)

    locked_keys: set[tuple[int, int, int]] = set()
    for lock in payload.locked_assignments:
        if lock.date not in day_index_map:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Locked assignment date {lock.date.isoformat()} is outside the roster window.",
            )
        if lock.staff_id not in staff_id_set:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Locked staff_id={lock.staff_id} does not exist or is inactive.",
            )
        if lock.shift_type_id not in shift_id_set:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Locked shift_type_id={lock.shift_type_id} does not exist.",
            )
        d_idx = day_index_map[lock.date]
        if (lock.staff_id, d_idx) in leave_blocks:
            conflict_item = DiagnosticItem(
                rule_code="SL-LOCK-01",
                severity="ERROR",
                affected_date=lock.date.isoformat(),
                shift_name=next((s.name for s in shift_types if s.id == lock.shift_type_id), None),
                deficit_count=1,
                summary=(
                    f"Conflict: staff_id={lock.staff_id} has approved leave on {lock.date.isoformat()} "
                    "and cannot be locked to a shift."
                ),
                suggested_action="Unlock the shift or cancel/adjust the approved leave request.",
            )
            return RosterGenerateResponse(
                status="INFEASIBLE",
                rule_pack_version=rules["rule_pack_version"],
                regime=payload.regime,
                total_assignments=0,
                assignments=[],
                fairness=None,
                diagnostics=[conflict_item.summary],
                structured_diagnostics=[conflict_item],
            )
        locked_keys.add((lock.staff_id, d_idx, lock.shift_type_id))

    model = cp_model.CpModel()
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    for emp in staff_list:
        for d_idx in range(len(days)):
            for st in shift_types:
                var = model.NewBoolVar(f"x_{emp.id}_{d_idx}_{st.id}")
                x[(emp.id, d_idx, st.id)] = var
                if (emp.id, d_idx) in leave_blocks:
                    model.Add(var == 0)
                elif (emp.id, d_idx, st.id) in locked_keys:
                    model.Add(var == 1)

    shift_net_map = {st.id: _net_shift_minutes(st) for st in shift_types}
    _add_statutory_constraints(model, x, staff_list, shift_types, days, rules, shift_net_map)

    weights = payload.fairness_weights
    num_days = len(days)
    night_shift_ids = [st.id for st in shift_types if st.is_night]
    weekend_day_indices = [d_idx for d_idx, d_obj in enumerate(days) if d_obj.weekday() in (5, 6)]

    objective_terms: list[cp_model.LinearExpr] = []

    for emp in staff_list:
        for d_idx in range(num_days):
            for st in shift_types:
                objective_terms.append(x[(emp.id, d_idx, st.id)] * (65 if st.is_night else 60))

    if night_shift_ids and weights.night_balance_weight > 0:
        night_vars = []
        for emp in staff_list:
            n_var = model.NewIntVar(0, num_days, f"night_cnt_{emp.id}")
            model.Add(
                n_var
                == sum(x[(emp.id, d_idx, st_id)] for d_idx in range(num_days) for st_id in night_shift_ids)
            )
            night_vars.append(n_var)
        max_nights = model.NewIntVar(0, num_days, "max_nights")
        min_nights = model.NewIntVar(0, num_days, "min_nights")
        model.AddMaxEquality(max_nights, night_vars)
        model.AddMinEquality(min_nights, night_vars)
        objective_terms.append((max_nights - min_nights) * weights.night_balance_weight)

    if weekend_day_indices and weights.weekend_balance_weight > 0:
        wknd_vars = []
        for emp in staff_list:
            w_var = model.NewIntVar(0, len(weekend_day_indices), f"wknd_cnt_{emp.id}")
            model.Add(
                w_var
                == sum(x[(emp.id, d_idx, st.id)] for d_idx in weekend_day_indices for st in shift_types)
            )
            wknd_vars.append(w_var)
        max_wknds = model.NewIntVar(0, len(weekend_day_indices), "max_wknds")
        min_wknds = model.NewIntVar(0, len(weekend_day_indices), "min_wknds")
        model.AddMaxEquality(max_wknds, wknd_vars)
        model.AddMinEquality(min_wknds, wknd_vars)
        objective_terms.append((max_wknds - min_wknds) * weights.weekend_balance_weight)

    if weights.overtime_balance_weight > 0:
        max_possible_ot = num_days * 24 * 60
        ot_vars = []
        for emp in staff_list:
            reg_cap = (
                min(rules["max_weekly_regular_minutes"], emp.contract.max_weekly_hours * 60)
                if emp.contract
                else rules["max_weekly_regular_minutes"]
            )
            weekly_ot_terms = []
            for w_idx, week_start in enumerate(range(0, num_days, 7)):
                week_indices = list(range(week_start, min(week_start + 7, num_days)))
                wk_mins = model.NewIntVar(0, 7 * 24 * 60, f"wk_mins_{emp.id}_{w_idx}")
                model.Add(
                    wk_mins
                    == sum(
                        x[(emp.id, d_idx, st.id)] * shift_net_map[st.id]
                        for d_idx in week_indices
                        for st in shift_types
                    )
                )
                wk_ot = model.NewIntVar(0, 7 * 24 * 60, f"wk_ot_{emp.id}_{w_idx}")
                model.Add(wk_ot >= wk_mins - reg_cap)
                weekly_ot_terms.append(wk_ot)

            total_ot = model.NewIntVar(0, max_possible_ot, f"tot_ot_{emp.id}")
            model.Add(total_ot == sum(weekly_ot_terms))
            ot_vars.append(total_ot)

        max_ot = model.NewIntVar(0, max_possible_ot, "max_ot")
        min_ot = model.NewIntVar(0, max_possible_ot, "min_ot")
        model.AddMaxEquality(max_ot, ot_vars)
        model.AddMinEquality(min_ot, ot_vars)
        ot_spread_units = model.NewIntVar(0, max_possible_ot // 30 + 1, "ot_spread_units")
        model.AddDivisionEquality(ot_spread_units, max_ot - min_ot, 30)
        objective_terms.append(ot_spread_units * weights.overtime_balance_weight)

    pref_map = {p.staff_id: p for p in payload.preferences}
    if pref_map and weights.preference_weight > 0:
        for emp in staff_list:
            pref = pref_map.get(emp.id)
            if pref is None:
                continue
            avoid_indices = {day_index_map[d] for d in pref.avoid_dates if d in day_index_map}
            preferred_shifts = set(pref.preferred_shift_type_ids)
            for d_idx in range(num_days):
                for st in shift_types:
                    if d_idx in avoid_indices:
                        objective_terms.append(x[(emp.id, d_idx, st.id)] * weights.preference_weight)
                    if preferred_shifts and st.id not in preferred_shifts:
                        objective_terms.append(x[(emp.id, d_idx, st.id)] * weights.preference_weight)

    model.Minimize(sum(objective_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = payload.time_limit_seconds
    solve_status = solver.Solve(model)

    if solve_status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        plain_diag, structured_diag = _analyze_infeasibility_root_causes(
            staff_list=staff_list,
            shift_types=shift_types,
            days=days,
            rules=rules,
            blocked_staff_days=leave_blocks,
            shift_net_map=shift_net_map,
        )
        return RosterGenerateResponse(
            status="INFEASIBLE",
            rule_pack_version=rules["rule_pack_version"],
            regime=payload.regime,
            total_assignments=0,
            assignments=[],
            fairness=None,
            diagnostics=plain_diag,
            structured_diagnostics=structured_diag,
        )

    assignments: list[AssignmentItem] = []
    for d_idx, current_day in enumerate(days):
        for st in shift_types:
            for emp in staff_list:
                if solver.Value(x[(emp.id, d_idx, st.id)]) == 1:
                    assignments.append(
                        AssignmentItem(
                            date=current_day.isoformat(),
                            shift_type_id=st.id,
                            shift_name=st.name,
                            staff_id=emp.id,
                            employee_code=emp.employee_code,
                            staff_name=emp.full_name,
                            net_minutes=shift_net_map[st.id],
                            is_night=st.is_night,
                            is_locked=(emp.id, d_idx, st.id) in locked_keys,
                            diff_status="UNCHANGED",
                        )
                    )

    fairness_metrics = _compute_fairness_metrics(assignments, staff_list, days, rules, pref_map)

    return RosterGenerateResponse(
        status="OPTIMAL" if solve_status == cp_model.OPTIMAL else "FEASIBLE",
        rule_pack_version=rules["rule_pack_version"],
        regime=payload.regime,
        total_assignments=len(assignments),
        assignments=assignments,
        fairness=fairness_metrics,
        diagnostics=[],
        structured_diagnostics=[],
    )


def _run_background_solver_job(job_id: str, payload: RosterGenerateRequest) -> None:
    """[SC-215] Background worker executing CP-SAT roster solve with time limit."""
    job = _SOLVER_JOBS.get(job_id)
    if job is None:
        return
    job.status = "RUNNING"
    try:
        with SessionLocal() as session:
            result = _solve_roster_sync(payload=payload, session=session)
        job.result = result
        job.status = "COMPLETED"
    except Exception as exc:
        job.error = str(exc)
        job.status = "FAILED"


@router.post("/generate", response_model=RosterGenerateResponse)
def generate_roster(
    payload: RosterGenerateRequest,
    session: Session = Depends(get_db_session),
) -> RosterGenerateResponse:
    return _solve_roster_sync(payload=payload, session=session)


@router.post("/jobs", response_model=RosterJobStatusResponse, status_code=status.HTTP_202_ACCEPTED)
def enqueue_roster_solver_job(
    payload: RosterGenerateRequest,
    background_tasks: BackgroundTasks,
) -> RosterJobStatusResponse:
    """[SC-215] Enqueue an asynchronous CP-SAT solver job with configurable time_limit_seconds."""
    job_id = uuid4().hex
    job = RosterJobStatusResponse(
        job_id=job_id,
        status="PENDING",
        time_limit_seconds=payload.time_limit_seconds,
        result=None,
        error=None,
    )
    _SOLVER_JOBS[job_id] = job
    background_tasks.add_task(_run_background_solver_job, job_id, payload)
    return job


@router.get("/jobs/{job_id}", response_model=RosterJobStatusResponse)
def get_roster_solver_job(job_id: str) -> RosterJobStatusResponse:
    """[SC-215] Poll background solver job status and completed roster payload."""
    job = _SOLVER_JOBS.get(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Solver job '{job_id}' not found.",
        )
    return job


@router.post("/assignments/override", response_model=ManualOverrideResponse)
def override_and_lock_assignment(
    payload: ManualOverrideRequest,
    session: Session = Depends(get_db_session),
) -> ManualOverrideResponse:
    """Apply a supervisor lock or manual shift override and re-validate against SL-2026-v1 rules."""
    rules = get_regime_rules(regime=payload.regime)
    days = [payload.start_date + timedelta(days=offset) for offset in range(payload.num_days)]
    day_index_map = {d.isoformat(): idx for idx, d in enumerate(days)}

    target_date_str = payload.target_date.isoformat()
    if target_date_str not in day_index_map:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Target date {target_date_str} is outside the roster period.",
        )

    staff = session.scalar(
        select(Staff)
        .where(Staff.id == payload.target_staff_id)
        .options(selectinload(Staff.contract), selectinload(Staff.skills).selectinload(StaffSkill.skill))
    )
    if staff is None or not staff.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Active staff member with id={payload.target_staff_id} not found.",
        )

    shift_types = session.scalars(
        select(ShiftType).options(selectinload(ShiftType.coverage_requirement))
    ).all()
    shift_map = {st.id: st for st in shift_types}
    shift_net_map = {st.id: _net_shift_minutes(st) for st in shift_types}

    new_shift: ShiftType | None = None
    if payload.new_shift_type_id is not None:
        new_shift = shift_map.get(payload.new_shift_type_id)
        if new_shift is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"ShiftType with id={payload.new_shift_type_id} not found.",
            )

    updated_assignments: list[AssignmentItem] = []
    existing_on_target: AssignmentItem | None = None
    for item in payload.assignments:
        if item.staff_id == payload.target_staff_id and item.date == target_date_str:
            existing_on_target = item
            continue
        updated_assignments.append(item.model_copy())

    applied_item: AssignmentItem | None = None
    if new_shift is not None:
        applied_item = AssignmentItem(
            date=target_date_str,
            shift_type_id=new_shift.id,
            shift_name=new_shift.name,
            staff_id=staff.id,
            employee_code=staff.employee_code,
            staff_name=staff.full_name,
            net_minutes=shift_net_map[new_shift.id],
            is_night=new_shift.is_night,
            is_locked=payload.is_locked,
            diff_status="REASSIGNED",
        )
        updated_assignments.append(applied_item)
    elif existing_on_target is not None and payload.is_locked:
        applied_item = existing_on_target.model_copy(update={"is_locked": payload.is_locked})
        updated_assignments.append(applied_item)

    violations: list[str] = []
    emp_day_shifts: dict[int, list[AssignmentItem]] = {}
    for item in updated_assignments:
        if item.staff_id == staff.id and item.date in day_index_map:
            emp_day_shifts.setdefault(day_index_map[item.date], []).append(item)

    for d_idx, items_on_day in emp_day_shifts.items():
        if len(items_on_day) > 1:
            violations.append(
                f"[HC-1] {staff.full_name} has {len(items_on_day)} shifts on {days[d_idx].isoformat()} (max 1 allowed)."
            )

    min_rest = rules["min_rest_between_shifts_minutes"]
    for d_idx in range(len(days) - 1):
        curr_items = emp_day_shifts.get(d_idx, [])
        next_items = emp_day_shifts.get(d_idx + 1, [])
        for c_item in curr_items:
            for n_item in next_items:
                prev_st = shift_map.get(c_item.shift_type_id)
                next_st = shift_map.get(n_item.shift_type_id)
                if prev_st and next_st and _shifts_violate_rest(prev_st, next_st, min_rest):
                    violations.append(
                        f"[SL-HC-06] Less than {min_rest // 60}h rest for {staff.full_name} between "
                        f"{c_item.shift_name} ({days[d_idx].isoformat()}) and {n_item.shift_name} ({days[d_idx + 1].isoformat()})."
                    )

    max_week_total = rules["max_weekly_regular_minutes"] + rules["max_weekly_overtime_minutes"]
    contract_cap = (
        (staff.contract.max_weekly_hours * 60 + rules["max_weekly_overtime_minutes"])
        if staff.contract
        else max_week_total
    )
    effective_weekly_cap = min(max_week_total, contract_cap)

    for week_start in range(0, len(days), 7):
        week_indices = list(range(week_start, min(week_start + 7, len(days))))
        week_minutes = sum(
            item.net_minutes
            for d_idx in week_indices
            for item in emp_day_shifts.get(d_idx, [])
        )
        if week_minutes > effective_weekly_cap:
            violations.append(
                f"[SL-HC-02/03] {staff.full_name} reaches {week_minutes / 60:.1f}h in week starting "
                f"{days[week_start].isoformat()}, exceeding statutory cap of {effective_weekly_cap / 60:.1f}h."
            )

        if len(week_indices) == 7:
            worked_days = sum(1 for d_idx in week_indices if len(emp_day_shifts.get(d_idx, [])) > 0)
            if worked_days > 6:
                violations.append(
                    f"[SL-HC-04] {staff.full_name} works all 7 days in week starting "
                    f"{days[week_start].isoformat()} (minimum 1 full rest day required)."
                )

    if violations:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Manual override violates Sri Lankan statutory labour rules.",
                "rule_pack_version": rules["rule_pack_version"],
                "regime": payload.regime,
                "violations": violations,
            },
        )

    warnings: list[str] = []
    for current_day in days:
        d_str = current_day.isoformat()
        for st in shift_types:
            cov = st.coverage_requirement
            if cov is None:
                continue
            assigned_count = sum(
                1 for item in updated_assignments if item.date == d_str and item.shift_type_id == st.id
            )
            if assigned_count < cov.required_staff:
                warnings.append(
                    f"Coverage warning: {st.name} on {d_str} has {assigned_count}/{cov.required_staff} staff."
                )

    updated_assignments.sort(key=lambda a: (a.date, a.shift_type_id, a.staff_id))

    return ManualOverrideResponse(
        rule_pack_version=rules["rule_pack_version"],
        regime=payload.regime,
        is_compliant=True,
        total_assignments=len(updated_assignments),
        assignments=updated_assignments,
        applied_override=applied_item,
        warnings=warnings,
    )


@router.post("/repair", response_model=RosterRepairResponse)
def repair_roster_minimal_disruption(
    payload: RosterRepairRequest,
    session: Session = Depends(get_db_session),
) -> RosterRepairResponse:
    """Re-solve a roster after staff absences and approved leaves with minimal perturbation."""
    rules = get_regime_rules(regime=payload.regime)

    staff_list = session.scalars(
        select(Staff)
        .where(Staff.is_active.is_(True))
        .options(selectinload(Staff.contract), selectinload(Staff.skills).selectinload(StaffSkill.skill))
        .order_by(Staff.id)
    ).all()

    shift_types = session.scalars(
        select(ShiftType)
        .options(
            selectinload(ShiftType.coverage_requirement).selectinload(
                CoverageRequirement.skill_requirements
            )
        )
        .order_by(ShiftType.id)
    ).all()

    if not staff_list or not shift_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Active staff and shift types are required to repair a roster.",
        )

    days = [payload.start_date + timedelta(days=offset) for offset in range(payload.num_days)]
    day_index_map = {d: idx for idx, d in enumerate(days)}
    day_str_index_map = {d.isoformat(): idx for idx, d in enumerate(days)}

    blocked_staff_days: set[tuple[int, int]] = _approved_leave_blocks(session, days, day_index_map)
    for absence in payload.absences:
        if absence.date is None:
            for d_idx in range(len(days)):
                blocked_staff_days.add((absence.staff_id, d_idx))
        elif absence.date in day_index_map:
            blocked_staff_days.add((absence.staff_id, day_index_map[absence.date]))

    prev_keys: set[tuple[int, int, int]] = set()
    prev_slot_to_staff: dict[tuple[str, int], set[int]] = {}
    locked_keys: set[tuple[int, int, int]] = set()

    for item in payload.existing_assignments:
        if item.date in day_str_index_map:
            d_idx = day_str_index_map[item.date]
            key = (item.staff_id, d_idx, item.shift_type_id)
            prev_keys.add(key)
            prev_slot_to_staff.setdefault((item.date, item.shift_type_id), set()).add(item.staff_id)
            if item.is_locked:
                locked_keys.add(key)

    for lock in payload.locked_assignments:
        if lock.date in day_index_map:
            locked_keys.add((lock.staff_id, day_index_map[lock.date], lock.shift_type_id))

    for staff_id, d_idx, _ in locked_keys:
        if (staff_id, d_idx) in blocked_staff_days:
            conflict_item = DiagnosticItem(
                rule_code="SL-LOCK-01",
                severity="ERROR",
                affected_date=days[d_idx].isoformat(),
                shift_name=None,
                deficit_count=1,
                summary=(
                    f"Conflict: staff_id={staff_id} is both locked and marked absent/on leave on {days[d_idx].isoformat()}."
                ),
                suggested_action="Unlock the assignment or clear the absence before running minimal-disruption repair.",
            )
            return RosterRepairResponse(
                status="INFEASIBLE",
                rule_pack_version=rules["rule_pack_version"],
                regime=payload.regime,
                total_assignments=0,
                unchanged_count=0,
                changed_count=0,
                removed_assignments=[],
                assignments=[],
                diagnostics=[conflict_item.summary, conflict_item.suggested_action],
                structured_diagnostics=[conflict_item],
            )

    model = cp_model.CpModel()
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    for emp in staff_list:
        for d_idx in range(len(days)):
            for st in shift_types:
                key = (emp.id, d_idx, st.id)
                var = model.NewBoolVar(f"x_{emp.id}_{d_idx}_{st.id}")
                x[key] = var

                if (emp.id, d_idx) in blocked_staff_days:
                    model.Add(var == 0)
                elif key in locked_keys:
                    model.Add(var == 1)

                if (emp.id, d_idx) not in blocked_staff_days:
                    model.AddHint(var, 1 if key in prev_keys else 0)

    shift_net_map = {st.id: _net_shift_minutes(st) for st in shift_types}
    _add_statutory_constraints(model, x, staff_list, shift_types, days, rules, shift_net_map)

    perturbation_terms: list[cp_model.LinearExpr] = []
    for emp in staff_list:
        for d_idx in range(len(days)):
            for st in shift_types:
                key = (emp.id, d_idx, st.id)
                var = x[key]
                night_tiebreak = 5 if st.is_night else 1
                if key in prev_keys:
                    perturbation_terms.append((1 - var) * 100 + var * night_tiebreak)
                else:
                    perturbation_terms.append(var * (100 + night_tiebreak))

    model.Minimize(sum(perturbation_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = payload.time_limit_seconds
    solve_status = solver.Solve(model)

    if solve_status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        plain_diag, structured_diag = _analyze_infeasibility_root_causes(
            staff_list=staff_list,
            shift_types=shift_types,
            days=days,
            rules=rules,
            blocked_staff_days=blocked_staff_days,
            shift_net_map=shift_net_map,
        )
        return RosterRepairResponse(
            status="INFEASIBLE",
            rule_pack_version=rules["rule_pack_version"],
            regime=payload.regime,
            total_assignments=0,
            unchanged_count=0,
            changed_count=0,
            removed_assignments=[],
            assignments=[],
            diagnostics=plain_diag,
            structured_diagnostics=structured_diag,
        )

    repaired_assignments: list[AssignmentItem] = []
    new_keys: set[tuple[int, int, int]] = set()
    unchanged_count = 0
    changed_count = 0

    for d_idx, current_day in enumerate(days):
        d_str = current_day.isoformat()
        for st in shift_types:
            for emp in staff_list:
                key = (emp.id, d_idx, st.id)
                if solver.Value(x[key]) == 1:
                    new_keys.add(key)
                    if key in prev_keys:
                        diff_label: Literal["UNCHANGED", "REASSIGNED", "ADDED"] = "UNCHANGED"
                        unchanged_count += 1
                    elif (d_str, st.id) in prev_slot_to_staff:
                        diff_label = "REASSIGNED"
                        changed_count += 1
                    else:
                        diff_label = "ADDED"
                        changed_count += 1

                    repaired_assignments.append(
                        AssignmentItem(
                            date=d_str,
                            shift_type_id=st.id,
                            shift_name=st.name,
                            staff_id=emp.id,
                            employee_code=emp.employee_code,
                            staff_name=emp.full_name,
                            net_minutes=shift_net_map[st.id],
                            is_night=st.is_night,
                            is_locked=key in locked_keys,
                            diff_status=diff_label,
                        )
                    )

    removed_assignments = [
        item
        for item in payload.existing_assignments
        if item.date in day_str_index_map
        and (item.staff_id, day_str_index_map[item.date], item.shift_type_id) not in new_keys
    ]

    return RosterRepairResponse(
        status="OPTIMAL" if solve_status == cp_model.OPTIMAL else "FEASIBLE",
        rule_pack_version=rules["rule_pack_version"],
        regime=payload.regime,
        total_assignments=len(repaired_assignments),
        unchanged_count=unchanged_count,
        changed_count=changed_count,
        removed_assignments=removed_assignments,
        assignments=repaired_assignments,
        diagnostics=[],
        structured_diagnostics=[],
    )

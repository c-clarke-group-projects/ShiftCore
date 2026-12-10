"""FastAPI roster generation, assignment locking, manual override, and minimal-disruption repair endpoints."""

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from ortools.sat.python import cp_model
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db_session
from app.models import CoverageRequirement, ShiftType, Staff, StaffSkill
from app.rules.loader import get_regime_rules

router = APIRouter(prefix="/api/rosters", tags=["roster solver"])


class LockedAssignmentInput(BaseModel):
    date: date
    shift_type_id: int
    staff_id: int


class RosterGenerateRequest(BaseModel):
    start_date: date
    num_days: int = Field(default=7, ge=1, le=31)
    regime: Literal["shop_and_office", "factories_ordinance"] = "shop_and_office"
    time_limit_seconds: float = Field(default=5.0, gt=0.1, le=30.0)
    locked_assignments: list[LockedAssignmentInput] = Field(default_factory=list)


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
    diagnostics: list[str]


class ManualOverrideRequest(BaseModel):
    start_date: date
    num_days: int = Field(default=7, ge=1, le=31)
    regime: Literal["shop_and_office", "factories_ordinance"] = "shop_and_office"
    assignments: list[AssignmentItem]
    target_date: date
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
    date: date | None = Field(
        default=None,
        description="Specific absent date; if omitted, staff member is unavailable for the full roster window.",
    )


class RosterRepairRequest(BaseModel):
    start_date: date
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


def _add_statutory_constraints(
    model: cp_model.CpModel,
    x: dict[tuple[int, int, int], cp_model.IntVar],
    staff_list: list[Staff],
    shift_types: list[ShiftType],
    days: list[date],
    rules: dict,
    shift_net_map: dict[int, int],
) -> None:
    """Attach HC-1, HC-2, HC-3, SL-HC-02/03, SL-HC-04, and SL-HC-06 hard constraints to the CP-SAT model."""
    # HC-1: At most 1 shift per employee per calendar day
    for emp in staff_list:
        for d_idx in range(len(days)):
            model.Add(sum(x[(emp.id, d_idx, st.id)] for st in shift_types) <= 1)

    # HC-2 & HC-3: Minimum headcount and skill-specific coverage per shift per day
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

    # SL-HC-06: Minimum inter-shift rest (660 minutes = 11 hours default)
    min_rest = rules["min_rest_between_shifts_minutes"]
    for emp in staff_list:
        for d_idx in range(len(days) - 1):
            for prev_st in shift_types:
                for next_st in shift_types:
                    if _shifts_violate_rest(prev_st, next_st, min_rest):
                        model.Add(x[(emp.id, d_idx, prev_st.id)] + x[(emp.id, d_idx + 1, next_st.id)] <= 1)

    # SL-HC-02 + SL-HC-03 + SL-HC-04: Weekly regular + overtime cap & 1 full rest day per 7-day block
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


@router.post("/generate", response_model=RosterGenerateResponse)
def generate_roster(
    payload: RosterGenerateRequest,
    session: Session = Depends(get_db_session),
) -> RosterGenerateResponse:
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
        locked_keys.add((lock.staff_id, day_index_map[lock.date], lock.shift_type_id))

    model = cp_model.CpModel()
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    for emp in staff_list:
        for d_idx in range(len(days)):
            for st in shift_types:
                var = model.NewBoolVar(f"x_{emp.id}_{d_idx}_{st.id}")
                x[(emp.id, d_idx, st.id)] = var
                if (emp.id, d_idx, st.id) in locked_keys:
                    model.Add(var == 1)

    shift_net_map = {st.id: _net_shift_minutes(st) for st in shift_types}
    _add_statutory_constraints(model, x, staff_list, shift_types, days, rules, shift_net_map)

    night_penalty = sum(
        x[(emp.id, d_idx, st.id)] * (10 if st.is_night else 1)
        for emp in staff_list
        for d_idx in range(len(days))
        for st in shift_types
    )
    model.Minimize(night_penalty)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = payload.time_limit_seconds
    solve_status = solver.Solve(model)

    if solve_status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return RosterGenerateResponse(
            status="INFEASIBLE",
            rule_pack_version=rules["rule_pack_version"],
            regime=payload.regime,
            total_assignments=0,
            assignments=[],
            diagnostics=[
                f"No feasible roster found under {rules['rule_pack_version']} ({payload.regime}).",
                "Check that active staff count, locked assignments, and skill quotas satisfy daily shift coverage alongside 11h rest and 1 weekly rest day.",
            ],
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

    return RosterGenerateResponse(
        status="OPTIMAL" if solve_status == cp_model.OPTIMAL else "FEASIBLE",
        rule_pack_version=rules["rule_pack_version"],
        regime=payload.regime,
        total_assignments=len(assignments),
        assignments=assignments,
        diagnostics=[],
    )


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
    """Re-solve a roster after staff absences with minimal perturbation to existing assignments."""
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

    # Build blocked (staff_id, day_idx) pairs from absences
    blocked_staff_days: set[tuple[int, int]] = set()
    for absence in payload.absences:
        if absence.date is None:
            for d_idx in range(len(days)):
                blocked_staff_days.add((absence.staff_id, d_idx))
        elif absence.date in day_index_map:
            blocked_staff_days.add((absence.staff_id, day_index_map[absence.date]))

    # Collect existing assignments & locked keys (from both existing_assignments.is_locked and locked_assignments)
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

    # Detect impossible lock + absence conflict immediately
    for staff_id, d_idx, _ in locked_keys:
        if (staff_id, d_idx) in blocked_staff_days:
            return RosterRepairResponse(
                status="INFEASIBLE",
                rule_pack_version=rules["rule_pack_version"],
                regime=payload.regime,
                total_assignments=0,
                unchanged_count=0,
                changed_count=0,
                removed_assignments=[],
                assignments=[],
                diagnostics=[
                    f"Conflict: staff_id={staff_id} is both locked and marked absent on {days[d_idx].isoformat()}.",
                    "Unlock the assignment or clear the absence before running minimal-disruption repair.",
                ],
            )

    model = cp_model.CpModel()
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    for emp in staff_list:
        for d_idx in range(len(days)):
            for st in shift_types:
                key = (emp.id, d_idx, st.id)
                var = model.NewBoolVar(f"x_{emp.id}_{d_idx}_{st.id}")
                x[key] = var

                # Block absent staff on unavailable dates
                if (emp.id, d_idx) in blocked_staff_days:
                    model.Add(var == 0)
                # Pin locked assignments
                elif key in locked_keys:
                    model.Add(var == 1)

                # Warm-start hint from previous roster when not blocked
                if (emp.id, d_idx) not in blocked_staff_days:
                    model.AddHint(var, 1 if key in prev_keys else 0)

    shift_net_map = {st.id: _net_shift_minutes(st) for st in shift_types}
    _add_statutory_constraints(model, x, staff_list, shift_types, days, rules, shift_net_map)

    # Objective: Strongly penalize any deviation from existing_assignments (Hamming distance),
    # with a small secondary tie-breaker for night-shift minimization.
    perturbation_terms: list[cp_model.LinearExpr] = []
    for emp in staff_list:
        for d_idx in range(len(days)):
            for st in shift_types:
                key = (emp.id, d_idx, st.id)
                var = x[key]
                night_tiebreak = 5 if st.is_night else 1
                if key in prev_keys:
                    # Reward keeping existing assignment (penalize 1 - var by 100)
                    perturbation_terms.append((1 - var) * 100 + var * night_tiebreak)
                else:
                    # Penalize newly added assignment by 100
                    perturbation_terms.append(var * (100 + night_tiebreak))

    model.Minimize(sum(perturbation_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = payload.time_limit_seconds
    solve_status = solver.Solve(model)

    if solve_status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return RosterRepairResponse(
            status="INFEASIBLE",
            rule_pack_version=rules["rule_pack_version"],
            regime=payload.regime,
            total_assignments=0,
            unchanged_count=0,
            changed_count=0,
            removed_assignments=[],
            assignments=[],
            diagnostics=[
                f"No feasible repair found under {rules['rule_pack_version']} ({payload.regime}) after applying absences.",
                "Available active staff cannot cover required shifts without breaching 11h rest, weekly hour caps, or skill quotas.",
            ],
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
    )
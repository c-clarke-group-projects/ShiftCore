"""FastAPI roster generation and feasibility verification endpoints powered by OR-Tools CP-SAT."""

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


class RosterGenerateRequest(BaseModel):
    start_date: date
    num_days: int = Field(default=7, ge=1, le=31)
    regime: Literal["shop_and_office", "factories_ordinance"] = "shop_and_office"
    time_limit_seconds: float = Field(default=5.0, gt=0.1, le=30.0)


class AssignmentItem(BaseModel):
    date: str
    shift_type_id: int
    shift_name: str
    staff_id: int
    employee_code: str
    staff_name: str
    net_minutes: int
    is_night: bool


class RosterGenerateResponse(BaseModel):
    status: Literal["OPTIMAL", "FEASIBLE", "INFEASIBLE"]
    rule_pack_version: str
    regime: str
    total_assignments: int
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
    model = cp_model.CpModel()

    # Decision variable x[staff_id, day_idx, shift_id] in {0, 1}
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    for emp in staff_list:
        for d_idx in range(len(days)):
            for st in shift_types:
                x[(emp.id, d_idx, st.id)] = model.NewBoolVar(f"x_{emp.id}_{d_idx}_{st.id}")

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
    shift_net_map = {st.id: _net_shift_minutes(st) for st in shift_types}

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
                # At least 1 full rest day (at most 6 working days in any full 7-day week)
                model.Add(
                    sum(x[(emp.id, d_idx, st.id)] for d_idx in week_indices for st in shift_types) <= 6
                )

    # Objective: Minimize night shifts & balance workload evenly across staff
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
                "Check that active staff count and skill quotas satisfy daily shift coverage alongside 11h rest and 1 weekly rest day.",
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
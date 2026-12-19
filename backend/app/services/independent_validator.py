"""[SC-214] Standalone independent roster compliance auditor written separately from the CP-SAT solver."""

from datetime import date as DateType, timedelta

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import CoverageRequirement, LeaveRequest, LeaveStatus, ShiftType, Staff, StaffSkill
from app.rules.loader import get_regime_rules


class ValidatorAssignmentItem(BaseModel):
    date: DateType
    shift_type_id: int
    staff_id: int


class IndependentValidationRequest(BaseModel):
    start_date: DateType
    num_days: int = Field(default=7, ge=1, le=31)
    regime: str = Field(default="shop_and_office")
    assignments: list[ValidatorAssignmentItem]
    check_coverage: bool = True
    check_approved_leaves: bool = True


class ValidationFinding(BaseModel):
    rule_code: str
    severity: str
    message: str


class IndependentValidationResponse(BaseModel):
    valid: bool
    rule_pack_version: str
    regime: str
    checked_assignments: int
    violation_count: int
    findings: list[ValidationFinding]


def _shift_window_minutes(day_index: int, st: ShiftType) -> tuple[int, int]:
    """Return absolute (start_minute, end_minute) from day 0 midnight, handling overnight shifts."""
    base = day_index * 1440
    start_m = base + st.start_time.hour * 60 + st.start_time.minute
    end_m = base + st.end_time.hour * 60 + st.end_time.minute
    if end_m <= start_m:
        end_m += 1440
    return start_m, end_m


def audit_roster_independently(
    payload: IndependentValidationRequest,
    session: Session,
) -> IndependentValidationResponse:
    """Independently verify a generated or edited roster against SL-2026-v1 without touching CP-SAT."""
    rules = get_regime_rules(regime=payload.regime)
    days = [payload.start_date + timedelta(days=i) for i in range(payload.num_days)]
    day_to_idx = {d: idx for idx, d in enumerate(days)}

    staff_rows = session.scalars(
        select(Staff).options(
            selectinload(Staff.contract),
            selectinload(Staff.skills).selectinload(StaffSkill.skill),
        )
    ).all()
    staff_map = {s.id: s for s in staff_rows}

    shift_rows = session.scalars(
        select(ShiftType).options(
            selectinload(ShiftType.coverage_requirement).selectinload(
                CoverageRequirement.skill_requirements
            )
        )
    ).all()
    shift_map = {st.id: st for st in shift_rows}

    findings: list[ValidationFinding] = []
    by_emp: dict[int, list[ValidatorAssignmentItem]] = {}
    by_slot: dict[tuple[DateType, int], list[int]] = {}

    for item in payload.assignments:
        if item.date not in day_to_idx:
            findings.append(
                ValidationFinding(
                    rule_code="WINDOW-01",
                    severity="ERROR",
                    message=f"Assignment date {item.date.isoformat()} falls outside the roster window.",
                )
            )
            continue
        if item.staff_id not in staff_map or not staff_map[item.staff_id].is_active:
            findings.append(
                ValidationFinding(
                    rule_code="STAFF-01",
                    severity="ERROR",
                    message=f"Staff ID {item.staff_id} does not exist or is inactive.",
                )
            )
            continue
        if item.shift_type_id not in shift_map:
            findings.append(
                ValidationFinding(
                    rule_code="SHIFT-01",
                    severity="ERROR",
                    message=f"ShiftType ID {item.shift_type_id} does not exist.",
                )
            )
            continue

        by_emp.setdefault(item.staff_id, []).append(item)
        by_slot.setdefault((item.date, item.shift_type_id), []).append(item.staff_id)

    # 1. Check approved leave & unavailability conflicts ([SC-203] cross-audit)
    if payload.check_approved_leaves and payload.assignments:
        end_date = days[-1]
        approved_leaves = session.scalars(
            select(LeaveRequest).where(
                LeaveRequest.status == LeaveStatus.APPROVED.value,
                LeaveRequest.start_date <= end_date,
                LeaveRequest.end_date >= payload.start_date,
            )
        ).all()
        for lv in approved_leaves:
            for item in by_emp.get(lv.staff_id, []):
                if lv.start_date <= item.date <= lv.end_date:
                    emp_name = staff_map[lv.staff_id].full_name
                    findings.append(
                        ValidationFinding(
                            rule_code="LEAVE-HC-01",
                            severity="ERROR",
                            message=f"{emp_name} is assigned on {item.date.isoformat()} during approved {lv.leave_type} leave.",
                        )
                    )

    # 2. Per-employee checks: HC-1 (1 shift/day), SL-HC-01 (daily net hours), SL-HC-06 (11h rest),
    #    SL-HC-02/03 (weekly regular+OT cap), SL-HC-04 (1 full rest day per 7 days)
    min_rest = rules["min_rest_between_shifts_minutes"]
    max_daily_reg = rules["max_daily_regular_minutes"]
    max_week_total = rules["max_weekly_regular_minutes"] + rules["max_weekly_overtime_minutes"]

    for emp_id, emp_items in by_emp.items():
        emp = staff_map[emp_id]
        by_day: dict[int, list[ValidatorAssignmentItem]] = {}
        timed_windows: list[tuple[int, int, DateType, str]] = []

        for item in emp_items:
            d_idx = day_to_idx[item.date]
            by_day.setdefault(d_idx, []).append(item)
            st = shift_map[item.shift_type_id]
            s_min, e_min = _shift_window_minutes(d_idx, st)
            net_min = max(0, (e_min - s_min) - st.break_minutes)
            if net_min > max_daily_reg:
                findings.append(
                    ValidationFinding(
                        rule_code="SL-HC-01",
                        severity="ERROR",
                        message=f"{emp.full_name} shift '{st.name}' on {item.date.isoformat()} has {net_min}m net work (max {max_daily_reg}m).",
                    )
                )
            timed_windows.append((s_min, e_min, item.date, st.name))

        for d_idx, day_items in by_day.items():
            if len(day_items) > 1:
                findings.append(
                    ValidationFinding(
                        rule_code="HC-1",
                        severity="ERROR",
                        message=f"{emp.full_name} has {len(day_items)} shifts on {days[d_idx].isoformat()} (max 1 allowed).",
                    )
                )

        timed_windows.sort(key=lambda w: w[0])
        for idx in range(len(timed_windows) - 1):
            _, prev_end, prev_d, prev_name = timed_windows[idx]
            next_start, _, next_d, next_name = timed_windows[idx + 1]
            rest_gap = next_start - prev_end
            if rest_gap < min_rest:
                findings.append(
                    ValidationFinding(
                        rule_code="SL-HC-06",
                        severity="ERROR",
                        message=(
                            f"{emp.full_name} has only {rest_gap}m rest between {prev_name} ({prev_d.isoformat()}) "
                            f"and {next_name} ({next_d.isoformat()}); minimum {min_rest}m required."
                        ),
                    )
                )

        contract_cap = (
            (emp.contract.max_weekly_hours * 60 + rules["max_weekly_overtime_minutes"])
            if emp.contract
            else max_week_total
        )
        effective_week_cap = min(max_week_total, contract_cap)

        for wk_start in range(0, len(days), 7):
            wk_indices = list(range(wk_start, min(wk_start + 7, len(days))))
            wk_net = 0
            worked_days = 0
            for d_idx in wk_indices:
                d_items = by_day.get(d_idx, [])
                if d_items:
                    worked_days += 1
                for it in d_items:
                    st = shift_map[it.shift_type_id]
                    s_min, e_min = _shift_window_minutes(d_idx, st)
                    wk_net += max(0, (e_min - s_min) - st.break_minutes)

            if wk_net > effective_week_cap:
                findings.append(
                    ValidationFinding(
                        rule_code="SL-HC-02/03",
                        severity="ERROR",
                        message=(
                            f"{emp.full_name} works {wk_net}m in week starting {days[wk_start].isoformat()}, "
                            f"exceeding statutory cap of {effective_week_cap}m."
                        ),
                    )
                )
            if len(wk_indices) == 7 and worked_days > 6:
                findings.append(
                    ValidationFinding(
                        rule_code="SL-HC-04",
                        severity="ERROR",
                        message=f"{emp.full_name} works all 7 days in week starting {days[wk_start].isoformat()} (1 full rest day required).",
                    )
                )

    # 3. Shift headcount & skill coverage checks (HC-2 & HC-3)
    if payload.check_coverage:
        for d in days:
            for st in shift_rows:
                cov = st.coverage_requirement
                if cov is None:
                    continue
                assigned_ids = by_slot.get((d, st.id), [])
                if len(assigned_ids) < cov.required_staff:
                    findings.append(
                        ValidationFinding(
                            rule_code="HC-2",
                            severity="ERROR",
                            message=f"{st.name} on {d.isoformat()} has {len(assigned_ids)}/{cov.required_staff} staff.",
                        )
                    )
                for req_skill in cov.skill_requirements:
                    target = req_skill.skill_name.strip().lower()
                    qualified_cnt = sum(
                        1
                        for sid in assigned_ids
                        if any(
                            ss.skill and ss.skill.name.strip().lower() == target
                            for ss in staff_map[sid].skills
                        )
                    )
                    if qualified_cnt < req_skill.required_count:
                        findings.append(
                            ValidationFinding(
                                rule_code="HC-3",
                                severity="ERROR",
                                message=(
                                    f"{st.name} on {d.isoformat()} has {qualified_cnt}/{req_skill.required_count} "
                                    f"staff with skill '{req_skill.skill_name}'."
                                ),
                            )
                        )

    return IndependentValidationResponse(
        valid=len(findings) == 0,
        rule_pack_version=rules["rule_pack_version"],
        regime=payload.regime,
        checked_assignments=len(payload.assignments),
        violation_count=len(findings),
        findings=findings,
    )
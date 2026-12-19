"""[SC-206] Overtime, weekly holiday, and Sri Lanka Poya Day cost estimate engine."""

from datetime import date as DateType

from pydantic import BaseModel, Field

from app.rules.loader import get_regime_rules


class CostAssignmentInput(BaseModel):
    date: DateType
    staff_id: int
    staff_name: str = ""
    net_minutes: int = Field(ge=0)
    is_night: bool = False
    hourly_rate: float = Field(default=650.0, ge=0.0)


class CostEstimateRequest(BaseModel):
    regime: str = Field(default="shop_and_office")
    assignments: list[CostAssignmentInput]
    poya_dates: list[DateType] = Field(default_factory=list)
    public_holidays: list[DateType] = Field(default_factory=list)
    default_hourly_rate: float = Field(default=650.0, gt=0.0)


class StaffCostBreakdown(BaseModel):
    staff_id: int
    staff_name: str
    regular_hours: float
    overtime_hours: float
    weekly_holiday_hours: float
    poya_holiday_hours: float
    regular_cost_lkr: float
    overtime_cost_lkr: float
    holiday_premium_lkr: float
    night_allowance_lkr: float
    total_cost_lkr: float


class CostEstimateResponse(BaseModel):
    currency: str = "LKR"
    rule_pack_version: str
    regime: str
    total_regular_hours: float
    total_overtime_hours: float
    total_weekly_holiday_hours: float
    total_poya_holiday_hours: float
    total_regular_cost_lkr: float
    total_overtime_cost_lkr: float
    total_holiday_premium_lkr: float
    total_night_allowance_lkr: float
    grand_total_lkr: float
    staff_breakdown: list[StaffCostBreakdown]


def estimate_roster_cost(payload: CostEstimateRequest) -> CostEstimateResponse:
    """Calculate regular, 1.5x overtime, weekly holiday (Sunday), and Poya Day (1.5x/2.0x) payroll estimates."""
    rules = get_regime_rules(regime=payload.regime)
    weekly_reg_cap_mins = rules["max_weekly_regular_minutes"]
    poya_set = set(payload.poya_dates)
    public_hol_set = set(payload.public_holidays)

    # Group assignments by ISO calendar week (year, week_num) and staff_id
    by_staff: dict[int, list[CostAssignmentInput]] = {}
    for item in payload.assignments:
        by_staff.setdefault(item.staff_id, []).append(item)

    staff_rows: list[StaffCostBreakdown] = []
    tot_reg_h = tot_ot_h = tot_wh_h = tot_poya_h = 0.0
    tot_reg_c = tot_ot_c = tot_hol_c = tot_night_c = 0.0

    for staff_id, items in sorted(by_staff.items()):
        items_sorted = sorted(items, key=lambda a: a.date)
        staff_name = next((a.staff_name for a in items_sorted if a.staff_name), f"Staff #{staff_id}")
        rate = items_sorted[0].hourly_rate if items_sorted[0].hourly_rate > 0 else payload.default_hourly_rate

        # Track cumulative minutes per ISO week so excess over weekly_reg_cap_mins is billed at 1.5x overtime
        week_accum: dict[tuple[int, int], int] = {}
        reg_mins = ot_mins = wh_mins = poya_mins = night_shifts = 0

        for item in items_sorted:
            iso_yr, iso_wk, _ = item.date.isocalendar()
            wk_key = (iso_yr, iso_wk)
            prev_mins = week_accum.get(wk_key, 0)
            new_mins = prev_mins + item.net_minutes
            week_accum[wk_key] = new_mins

            if prev_mins >= weekly_reg_cap_mins:
                item_ot = item.net_minutes
                item_reg = 0
            elif new_mins > weekly_reg_cap_mins:
                item_ot = new_mins - weekly_reg_cap_mins
                item_reg = item.net_minutes - item_ot
            else:
                item_ot = 0
                item_reg = item.net_minutes

            reg_mins += item_reg
            ot_mins += item_ot

            if item.date in poya_set or item.date in public_hol_set:
                poya_mins += item.net_minutes
            elif item.date.weekday() == 6:  # Sunday weekly holiday
                wh_mins += item.net_minutes

            if item.is_night:
                night_shifts += 1

        reg_h = round(reg_mins / 60.0, 2)
        ot_h = round(ot_mins / 60.0, 2)
        wh_h = round(wh_mins / 60.0, 2)
        poya_h = round(poya_mins / 60.0, 2)

        # Sri Lanka statutory multipliers:
        # - Base regular hours @ 1.0x
        # - Overtime hours @ 1.5x (base 1.0x already in reg if overlapped, so net OT cost = ot_h * rate * 1.5)
        # - Weekly holiday (Sunday) extra premium +0.5x (total 1.5x)
        # - Poya / Statutory holiday extra premium +0.5x (total 1.5x under SL law)
        # - Flat LKR 350 night shift allowance per night duty
        reg_cost = round(reg_h * rate, 2)
        ot_cost = round(ot_h * rate * 1.5, 2)
        hol_premium = round((wh_h * rate * 0.5) + (poya_h * rate * 0.5), 2)
        night_allow = round(night_shifts * 350.0, 2)
        staff_total = round(reg_cost + ot_cost + hol_premium + night_allow, 2)

        tot_reg_h += reg_h
        tot_ot_h += ot_h
        tot_wh_h += wh_h
        tot_poya_h += poya_h
        tot_reg_c += reg_cost
        tot_ot_c += ot_cost
        tot_hol_c += hol_premium
        tot_night_c += night_allow

        staff_rows.append(
            StaffCostBreakdown(
                staff_id=staff_id,
                staff_name=staff_name,
                regular_hours=reg_h,
                overtime_hours=ot_h,
                weekly_holiday_hours=wh_h,
                poya_holiday_hours=poya_h,
                regular_cost_lkr=reg_cost,
                overtime_cost_lkr=ot_cost,
                holiday_premium_lkr=hol_premium,
                night_allowance_lkr=night_allow,
                total_cost_lkr=staff_total,
            )
        )

    grand_total = round(tot_reg_c + tot_ot_c + tot_hol_c + tot_night_c, 2)
    return CostEstimateResponse(
        rule_pack_version=rules["rule_pack_version"],
        regime=payload.regime,
        total_regular_hours=round(tot_reg_h, 2),
        total_overtime_hours=round(tot_ot_h, 2),
        total_weekly_holiday_hours=round(tot_wh_h, 2),
        total_poya_holiday_hours=round(tot_poya_h, 2),
        total_regular_cost_lkr=round(tot_reg_c, 2),
        total_overtime_cost_lkr=round(tot_ot_c, 2),
        total_holiday_premium_lkr=round(tot_hol_c, 2),
        total_night_allowance_lkr=round(tot_night_c, 2),
        grand_total_lkr=grand_total,
        staff_breakdown=staff_rows,
    )
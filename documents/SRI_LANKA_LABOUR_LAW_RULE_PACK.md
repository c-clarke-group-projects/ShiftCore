# Sri Lankan Labour-Law Research & Rostering Rule Pack (`SL-2026-v1`)

**Ticket:** `SC-117`  
**Jurisdiction:** Democratic Socialist Republic of Sri Lanka  
**Applicable Statutes:**
1. **Shop and Office Employees (Regulation of Employment and Remuneration) Act, No. 19 of 1954** (as amended) — applies to commercial establishments, offices, retail, hospitality front-of-house, and service operations.
2. **Factories Ordinance, No. 45 of 1942** (as amended) — applies to industrial, manufacturing, warehouse, and shift-based plant operations.
3. **Wages Boards Ordinance, No. 27 of 1941** — trade-specific minimum rest, overtime multipliers, and weekly holiday provisions.
4. **Employment of Women, Young Persons and Children Act, No. 47 of 1956** (as amended) — night-work restrictions, written consent, and welfare protections.

---

## 1. Statutory Hard Constraints Mapped to CP-SAT Solver (`ShiftCore`)

| Rule ID | Statutory Basis | Legal Requirement | Solver Hard Constraint (`HC`) |
| :--- | :--- | :--- | :--- |
| **`SL-HC-01`** | Shop & Office Act §3(1)(a); Factories Ord. §67 | Normal working day shall not exceed **8 hours** (excluding meal intervals); maximum daily spread-over **12 hours**. | `daily_regular_minutes <= 480`; shift duration + break $\le 720$ min. |
| **`SL-HC-02`** | Shop & Office Act §3(1)(b); Factories Ord. §67 | Normal working week shall not exceed **45 hours** (Shop & Office) or **48 hours** (Factories). | `weekly_regular_minutes <= 2700` (45h Shop & Office default) or `2880` (48h Factory profile). |
| **`SL-HC-03`** | Shop & Office Act §3(2) & Reg. 4 | Maximum overtime shall not exceed **12 hours per week** (48 hours per 4-week month). | `weekly_overtime_minutes <= 720` and `rolling_4week_overtime_minutes <= 2880`. |
| **`SL-HC-04`** | Shop & Office Act §5(1) | Every employee must receive **1.5 paid weekly holidays** (one full 24-hour rest day + one half-day) per week, or at least **1 full calendar rest day (24 consecutive hours)** in a 7-day window. | At least 1 full calendar day with `0` assigned work minutes per 7-day workweek (`min_full_rest_days_per_week = 1`). |
| **`SL-HC-05`** | Shop & Office Act §9 & Schedule | Mandatory uninterrupted meal/rest break: **30–60 minutes** for shifts exceeding 4 hours (no continuous work > 4 hours without break). | `break_minutes >= 30` when `gross_shift_minutes > 240`; `60` min for shifts $\ge 8$ hours. |
| **`SL-HC-06`** | Operational Safety & ILO/SL Standard | Minimum consecutive rest between the end of one shift and start of the next shift (**11 hours** standard; blocks Night $\rightarrow$ Morning clopening). | `next_shift_start - prev_shift_end >= 660` minutes (`min_rest_minutes = 660`). |
| **`SL-HC-07`** | Employment of Women, Young Persons & Children Act §2A | Night work (**10:00 PM – 5:00 AM**) requires explicit written employee consent, prior Commissioner notification, and limits consecutive night shifts (max **10 nights/month** or group-specific cap). | `is_night == True` allowed only if `night_work_consent == True` and `monthly_night_shifts <= max_monthly_night_shifts`. |
| **`SL-HC-08`** | Employment of Women, Young Persons & Children Act §2 & §3 | Persons under 18 (**Young Persons**) are strictly prohibited from night work (`10:00 PM – 5:00 AM`) and overtime exceeding statutory caps. | If `is_minor == True`, `is_night` assignments are strictly forbidden (`0`). |

---

## 2. Overtime & Holiday Remuneration Multipliers (Soft Cost / Payroll Metadata)

- **Standard Overtime (Shop & Office Act §7 / Factories Ord. §68):** `1.5x` hourly rate for hours above 8/day or 45/week.
- **Weekly Holiday Work (Shop & Office Act §5(2)):** `2.0x` daily/hourly rate + compensatory full rest day within the subsequent 6 days.
- **Public / Statutory Mercantile & Poya Holidays (Holidays Act No. 29 of 1971):** `2.0x` remuneration plus substitute holiday or `3.0x` total compensation if worked on Full Moon Poya Day.

---

## 3. Rule-Pack Versioning & Audit Traceability

Every generated roster stores `rule_pack_version = "SL-2026-v1"` and `statutory_regime` (`"shop_and_office"` or `"factories_ordinance"`) so compliance audits can deterministically reproduce why a schedule was feasible or infeasible.
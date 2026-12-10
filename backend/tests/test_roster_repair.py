"""Tests for [SC-204] Minimal-disruption CP-SAT roster repair engine."""

from datetime import date, time
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, ShiftType, Staff

client = TestClient(app)


def _seed_repair_scenario() -> tuple[list[int], int, int]:
    """Seed 3 active staff and 2 shift types (Morning & Day) each requiring 1 staff."""
    Base.metadata.create_all(bind=engine)
    suffix = uuid4().hex[:6]
    with SessionLocal() as session:
        staff_objs = [
            Staff(
                employee_code=f"EMP-R0{i}-{suffix}",
                full_name=f"Repair Staff {i}",
                email=f"repair{i}.{suffix}@shiftcore.lk",
                role_title="Associate",
                is_active=True,
            )
            for i in range(1, 4)
        ]
        morning = ShiftType(
            name=f"Repair Morning {suffix}",
            start_time=time(7, 0),
            end_time=time(15, 0),
            break_minutes=30,
            is_night=False,
        )
        day_shift = ShiftType(
            name=f"Repair Day {suffix}",
            start_time=time(9, 0),
            end_time=time(17, 0),
            break_minutes=30,
            is_night=False,
        )
        session.add_all([*staff_objs, morning, day_shift])
        session.flush()

        session.add_all(
            [
                CoverageRequirement(shift_type_id=morning.id, required_staff=1),
                CoverageRequirement(shift_type_id=day_shift.id, required_staff=1),
            ]
        )
        session.commit()
        return [s.id for s in staff_objs], morning.id, day_shift.id


def test_minimal_disruption_repair_replaces_absent_employee_with_minimal_changes() -> None:
    staff_ids, morning_id, day_id = _seed_repair_scenario()
    start = date(2026, 12, 14)

    # 1. Generate initial 3-day roster
    gen_resp = client.post(
        "/api/rosters/generate",
        json={
            "start_date": start.isoformat(),
            "num_days": 3,
            "regime": "shop_and_office",
        },
    )
    assert gen_resp.status_code == 200
    initial_assignments = gen_resp.json()["assignments"]

    # Pick an assigned employee on Day 0 to mark absent
    day0_assignments = [
        a
        for a in initial_assignments
        if a["date"] == start.isoformat() and a["shift_type_id"] in (morning_id, day_id)
    ]
    assert len(day0_assignments) >= 2
    absent_emp_id = day0_assignments[0]["staff_id"]
    locked_other = day0_assignments[1]

    # 2. Repair roster with absent_emp_id unavailable on Day 0 and locked_other pinned
    repair_resp = client.post(
        "/api/rosters/repair",
        json={
            "start_date": start.isoformat(),
            "num_days": 3,
            "regime": "shop_and_office",
            "existing_assignments": initial_assignments,
            "absences": [{"staff_id": absent_emp_id, "date": start.isoformat()}],
            "locked_assignments": [
                {
                    "date": locked_other["date"],
                    "shift_type_id": locked_other["shift_type_id"],
                    "staff_id": locked_other["staff_id"],
                }
            ],
        },
    )
    assert repair_resp.status_code == 200
    body = repair_resp.json()
    assert body["status"] in ("OPTIMAL", "FEASIBLE")
    assert body["unchanged_count"] >= 4
    assert body["changed_count"] >= 1

    # Absent employee has zero assignments on Day 0
    assert not any(
        a["staff_id"] == absent_emp_id and a["date"] == start.isoformat()
        for a in body["assignments"]
    )
    # Locked employee stayed on their exact shift
    assert any(
        a["staff_id"] == locked_other["staff_id"]
        and a["date"] == locked_other["date"]
        and a["shift_type_id"] == locked_other["shift_type_id"]
        and a["is_locked"] is True
        and a["diff_status"] == "UNCHANGED"
        for a in body["assignments"]
    )
    # Every valid staff ID in repaired assignments comes from active staff
    assert all(a["staff_id"] in staff_ids for a in body["assignments"])
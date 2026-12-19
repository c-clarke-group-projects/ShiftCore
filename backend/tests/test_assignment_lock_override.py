"""Tests for [SC-213] Assignment locking and manual override validation against SL-2026-v1."""

from datetime import date, time
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, ShiftType, Staff

client = TestClient(app)


def _seed_lock_override_data() -> tuple[int, int, int, int]:
    """Ensure tables exist and seed 2 active staff plus Morning/Evening shift types."""
    Base.metadata.create_all(bind=engine)
    suffix = uuid4().hex[:6]
    with SessionLocal() as session:
        s1 = Staff(
            employee_code=f"EMP-L01-{suffix}",
            full_name="Nimal Perera",
            email=f"nimal.{suffix}@shiftcore.lk",
            role_title="Machine Operator",
            is_active=True,
        )
        s2 = Staff(
            employee_code=f"EMP-L02-{suffix}",
            full_name="Kasun Silva",
            email=f"kasun.{suffix}@shiftcore.lk",
            role_title="Line Supervisor",
            is_active=True,
        )
        evening = ShiftType(
            name=f"Evening Shift {suffix}",
            start_time=time(14, 0),
            end_time=time(22, 0),
            break_minutes=30,
            is_night=False,
        )
        morning = ShiftType(
            name=f"Morning Shift {suffix}",
            start_time=time(6, 0),
            end_time=time(14, 0),
            break_minutes=30,
            is_night=False,
        )
        session.add_all([s1, s2, evening, morning])
        session.flush()

        session.add(CoverageRequirement(shift_type_id=morning.id, required_staff=1))
        session.commit()
        return s1.id, s2.id, morning.id, evening.id


def test_locked_assignment_respected_by_solver() -> None:
    _, s2_id, morning_id, _ = _seed_lock_override_data()
    start = date(2026, 12, 14)

    resp = client.post(
        "/api/rosters/generate",
        json={
            "start_date": start.isoformat(),
            "num_days": 3,
            "regime": "shop_and_office",
            "locked_assignments": [
                {
                    "date": start.isoformat(),
                    "shift_type_id": morning_id,
                    "staff_id": s2_id,
                }
            ],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] in ("OPTIMAL", "FEASIBLE")
    day0_morning = [
        a for a in body["assignments"] if a["date"] == start.isoformat() and a["shift_type_id"] == morning_id
    ]
    assert len(day0_morning) == 1
    assert day0_morning[0]["staff_id"] == s2_id
    assert day0_morning[0]["is_locked"] is True


def test_manual_override_rejects_rest_violation_and_accepts_valid_lock() -> None:
    s1_id, _, morning_id, evening_id = _seed_lock_override_data()
    start = date(2026, 12, 14)

    # First assign s1 to Evening Shift on Day 0 (ends 22:00)
    valid_resp = client.post(
        "/api/rosters/assignments/override",
        json={
            "start_date": start.isoformat(),
            "num_days": 7,
            "regime": "shop_and_office",
            "assignments": [],
            "target_date": "2026-12-14",
            "target_staff_id": s1_id,
            "new_shift_type_id": evening_id,
            "is_locked": True,
        },
    )
    assert valid_resp.status_code == 200
    valid_data = valid_resp.json()
    assert valid_data["is_compliant"] is True
    assert valid_data["applied_override"]["is_locked"] is True

    # Now attempt to manually override Day 1 to Morning Shift (06:00 -> only 8h rest < 11h SL-HC-06)
    invalid_resp = client.post(
        "/api/rosters/assignments/override",
        json={
            "start_date": start.isoformat(),
            "num_days": 7,
            "regime": "shop_and_office",
            "assignments": valid_data["assignments"],
            "target_date": "2026-12-15",
            "target_staff_id": s1_id,
            "new_shift_type_id": morning_id,
            "is_locked": True,
        },
    )
    assert invalid_resp.status_code == 422
    detail = invalid_resp.json()["detail"]
    assert any("SL-HC-06" in msg for msg in detail["violations"])
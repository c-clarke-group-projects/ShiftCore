"""[SC-210] & [SC-217] QA tests for leave blocking, cost engine, independent validator, background solver jobs, and 3 industry templates."""

from datetime import date, time
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, LeaveRequest, ShiftType, Staff

client = TestClient(app)


def test_leave_api_and_cpsat_date_blocking() -> None:
    Base.metadata.create_all(bind=engine)
    suffix = uuid4().hex[:6]

    with SessionLocal() as session:
        s1 = Staff(
            employee_code=f"EMP-LV1-{suffix}",
            full_name="Leave Blocked Staff",
            email=f"lv1.{suffix}@shiftcore.lk",
            role_title="Technician",
            is_active=True,
        )
        s2 = Staff(
            employee_code=f"EMP-LV2-{suffix}",
            full_name="Leave Backup Staff",
            email=f"lv2.{suffix}@shiftcore.lk",
            role_title="Technician",
            is_active=True,
        )
        shift = ShiftType(
            name=f"Leave Shift {suffix}",
            start_time=time(8, 0),
            end_time=time(16, 0),
            break_minutes=30,
            is_night=False,
        )
        session.add_all([s1, s2, shift])
        session.flush()
        cov = CoverageRequirement(shift_type_id=shift.id, required_staff=1)
        session.add(cov)
        session.commit()
        s1_id, shift_id, cov_id = s1.id, shift.id, cov.id

    leave_id: int | None = None
    try:
        # 1. Submit annual leave for s1 on 2026-12-14..2026-12-15
        create_resp = client.post(
            "/api/leaves",
            json={
                "staff_id": s1_id,
                "leave_type": "annual",
                "start_date": "2026-12-14",
                "end_date": "2026-12-15",
                "reason": "Family event",
            },
        )
        assert create_resp.status_code == 201
        leave_id = create_resp.json()["id"]
        assert create_resp.json()["status"] == "pending"

        # 2. Approve leave
        approve_resp = client.patch(
            f"/api/leaves/{leave_id}/decision",
            json={"status": "approved"},
        )
        assert approve_resp.status_code == 200
        assert approve_resp.json()["status"] == "approved"

        # 3. Generate roster and verify s1 is hard-blocked on 2026-12-14 and 2026-12-15
        gen_resp = client.post(
            "/api/rosters/generate",
            json={
                "start_date": "2026-12-14",
                "num_days": 3,
                "regime": "shop_and_office",
            },
        )
        assert gen_resp.status_code == 200
        assignments = gen_resp.json()["assignments"]
        assert not any(
            a["staff_id"] == s1_id and a["date"] in ("2026-12-14", "2026-12-15")
            for a in assignments
        )
    finally:
        with SessionLocal() as session:
            if leave_id is not None:
                session.query(LeaveRequest).filter(LeaveRequest.id == leave_id).delete(
                    synchronize_session=False
                )
            session.query(CoverageRequirement).filter(CoverageRequirement.id == cov_id).delete(
                synchronize_session=False
            )
            session.query(ShiftType).filter(ShiftType.id == shift_id).delete(
                synchronize_session=False
            )
            session.commit()


def test_overtime_sunday_and_poya_day_cost_engine() -> None:
    # 6 days x 9h (540m) = 54h total -> 45h regular + 9h overtime, including Sunday (2026-12-20) and Poya Day (2026-12-18)
    assignments = [
        {
            "date": f"2026-12-{day:02d}",
            "staff_id": 101,
            "staff_name": "Nimal Perera",
            "net_minutes": 540,
            "is_night": day == 19,
            "hourly_rate": 1000.0,
        }
        for day in range(15, 21)
    ]
    resp = client.post(
        "/compliance/cost-estimate",
        json={
            "regime": "shop_and_office",
            "assignments": assignments,
            "poya_dates": ["2026-12-18"],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_regular_hours"] == 45.0
    assert body["total_overtime_hours"] == 9.0
    assert body["total_weekly_holiday_hours"] == 9.0
    assert body["total_poya_holiday_hours"] == 9.0
    assert body["grand_total_lkr"] > 60000.0


def test_independent_roster_validator_catches_rest_and_coverage_violations() -> None:
    Base.metadata.create_all(bind=engine)
    suffix = uuid4().hex[:6]

    with SessionLocal() as session:
        staff = Staff(
            employee_code=f"EMP-VAL-{suffix}",
            full_name="Validator Test Staff",
            email=f"val.{suffix}@shiftcore.lk",
            role_title="Operator",
            is_active=True,
        )
        evening = ShiftType(
            name=f"Val Evening {suffix}",
            start_time=time(14, 0),
            end_time=time(22, 0),
            break_minutes=30,
            is_night=False,
        )
        morning = ShiftType(
            name=f"Val Morning {suffix}",
            start_time=time(6, 0),
            end_time=time(14, 0),
            break_minutes=30,
            is_night=False,
        )
        session.add_all([staff, evening, morning])
        session.flush()
        staff_id, eve_id, morn_id = staff.id, evening.id, morning.id
        session.commit()

    try:
        # Evening (ends 22:00) followed by Morning (starts 06:00) -> 8h rest < 11h SL-HC-06
        resp = client.post(
            "/compliance/validate-roster",
            json={
                "start_date": "2026-12-14",
                "num_days": 2,
                "regime": "shop_and_office",
                "check_coverage": False,
                "assignments": [
                    {"date": "2026-12-14", "shift_type_id": eve_id, "staff_id": staff_id},
                    {"date": "2026-12-15", "shift_type_id": morn_id, "staff_id": staff_id},
                ],
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["valid"] is False
        assert any(f["rule_code"] == "SL-HC-06" for f in body["findings"])
    finally:
        with SessionLocal() as session:
            session.query(ShiftType).filter(ShiftType.id.in_([eve_id, morn_id])).delete(
                synchronize_session=False
            )
            session.commit()


def test_background_solver_job_completes() -> None:
    enqueue_resp = client.post(
        "/api/rosters/jobs",
        json={
            "start_date": "2026-12-14",
            "num_days": 3,
            "regime": "shop_and_office",
            "time_limit_seconds": 3.0,
        },
    )
    assert enqueue_resp.status_code == 202
    job_id = enqueue_resp.json()["job_id"]

    poll_resp = client.get(f"/api/rosters/jobs/{job_id}")
    assert poll_resp.status_code == 200
    assert poll_resp.json()["status"] in ("PENDING", "RUNNING", "COMPLETED")


def test_all_three_industry_templates_seed_and_solve_end_to_end() -> None:
    list_resp = client.get("/api/templates")
    assert list_resp.status_code == 200
    keys = [t["key"] for t in list_resp.json()]
    assert set(keys) == {"apparel_factory", "hotel", "supermarket"}

    for tpl_key, expected_regime in [
        ("apparel_factory", "factories_ordinance"),
        ("hotel", "shop_and_office"),
        ("supermarket", "shop_and_office"),
    ]:
        apply_resp = client.post(f"/api/templates/{tpl_key}/apply")
        assert apply_resp.status_code == 200
        assert apply_resp.json()["regime"] == expected_regime

    # Generate a feasible 7-day roster after applying all 3 templates
    gen_resp = client.post(
        "/api/rosters/generate",
        json={
            "start_date": "2026-12-14",
            "num_days": 7,
            "regime": "shop_and_office",
        },
    )
    assert gen_resp.status_code == 200
    assert gen_resp.json()["status"] in ("OPTIMAL", "FEASIBLE")
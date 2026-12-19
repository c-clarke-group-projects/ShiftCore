"""[SC-219] End-to-end Sprint 2 integration smoke test chaining generate, override/lock, and repair."""

from datetime import date, time
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, ShiftType, Staff

client = TestClient(app)


def test_sprint2_end_to_end_generate_override_and_repair_smoke() -> None:
    Base.metadata.create_all(bind=engine)
    suffix = uuid4().hex[:6]

    with SessionLocal() as session:
        staff_list = [
            Staff(
                employee_code=f"EMP-S2-{i}-{suffix}",
                full_name=f"Sprint2 Staff {i}",
                email=f"s2.staff{i}.{suffix}@shiftcore.lk",
                role_title="Technician",
                is_active=True,
            )
            for i in range(1, 5)
        ]
        morning = ShiftType(
            name=f"S2 Smoke Morning {suffix}",
            start_time=time(7, 0),
            end_time=time(15, 0),
            break_minutes=30,
            is_night=False,
        )
        evening = ShiftType(
            name=f"S2 Smoke Evening {suffix}",
            start_time=time(15, 0),
            end_time=time(23, 0),
            break_minutes=30,
            is_night=False,
        )
        session.add_all([*staff_list, morning, evening])
        session.flush()

        cov_m = CoverageRequirement(shift_type_id=morning.id, required_staff=1)
        cov_e = CoverageRequirement(shift_type_id=evening.id, required_staff=1)
        session.add_all([cov_m, cov_e])
        session.commit()

        staff_ids = [s.id for s in staff_list]
        morning_id = morning.id
        evening_id = evening.id
        cov_ids = [cov_m.id, cov_e.id]
        shift_ids = [morning.id, evening.id]

    try:
        # 1. Health & SL-2026-v1 rule pack check
        health_resp = client.get("/health")
        assert health_resp.status_code == 200

        start = date(2026, 12, 14)

        # 2. Generate 7-day roster with a locked shift ([SC-213]) and fairness preferences ([SC-212])
        gen_resp = client.post(
            "/api/rosters/generate",
            json={
                "start_date": start.isoformat(),
                "num_days": 7,
                "regime": "shop_and_office",
                "locked_assignments": [
                    {
                        "date": start.isoformat(),
                        "shift_type_id": morning_id,
                        "staff_id": staff_ids[0],
                    }
                ],
                "preferences": [
                    {
                        "staff_id": staff_ids[1],
                        "preferred_shift_type_ids": [evening_id],
                        "avoid_dates": [],
                    }
                ],
            },
        )
        assert gen_resp.status_code == 200
        gen_body = gen_resp.json()
        assert gen_body["status"] in ("OPTIMAL", "FEASIBLE")
        assert gen_body["fairness"] is not None
        assert 0.0 <= gen_body["fairness"]["overall_score"] <= 100.0

        # Confirm locked shift on Day 0
        assert any(
            a["date"] == start.isoformat()
            and a["shift_type_id"] == morning_id
            and a["staff_id"] == staff_ids[0]
            and a["is_locked"] is True
            for a in gen_body["assignments"]
        )

        # 3. Apply a manual lock/override check ([SC-213]) on an existing assignment
        target_item = next(
            a
            for a in gen_body["assignments"]
            if a["date"] == start.isoformat() and a["shift_type_id"] == evening_id
        )
        override_resp = client.post(
            "/api/rosters/assignments/override",
            json={
                "start_date": start.isoformat(),
                "num_days": 7,
                "regime": "shop_and_office",
                "assignments": gen_body["assignments"],
                "target_date": target_item["date"],
                "target_staff_id": target_item["staff_id"],
                "new_shift_type_id": target_item["shift_type_id"],
                "is_locked": True,
            },
        )
        assert override_resp.status_code == 200
        override_body = override_resp.json()
        assert override_body["is_compliant"] is True

        # 4. Mark an employee absent on Day 1 and run minimal-disruption repair ([SC-204])
        day1_str = "2026-12-15"
        day1_assignment = next(
            a
            for a in override_body["assignments"]
            if a["date"] == day1_str and a["shift_type_id"] in (morning_id, evening_id)
        )
        absent_staff_id = day1_assignment["staff_id"]

        repair_resp = client.post(
            "/api/rosters/repair",
            json={
                "start_date": start.isoformat(),
                "num_days": 7,
                "regime": "shop_and_office",
                "existing_assignments": override_body["assignments"],
                "absences": [{"staff_id": absent_staff_id, "date": day1_str}],
            },
        )
        assert repair_resp.status_code == 200
        repair_body = repair_resp.json()
        assert repair_body["status"] in ("OPTIMAL", "FEASIBLE")
        assert repair_body["unchanged_count"] >= 10
        assert repair_body["changed_count"] >= 1

        # Absent employee has no shifts on Day 1, and locked Day 0 shifts remain intact
        assert not any(
            a["staff_id"] == absent_staff_id and a["date"] == day1_str
            for a in repair_body["assignments"]
        )
        assert any(
            a["date"] == start.isoformat()
            and a["shift_type_id"] == morning_id
            and a["staff_id"] == staff_ids[0]
            and a["is_locked"] is True
            for a in repair_body["assignments"]
        )
    finally:
        with SessionLocal() as session:
            session.query(CoverageRequirement).filter(CoverageRequirement.id.in_(cov_ids)).delete(
                synchronize_session=False
            )
            session.query(ShiftType).filter(ShiftType.id.in_(shift_ids)).delete(
                synchronize_session=False
            )
            session.commit()
"""[SC-306] End-to-end Sprint 3 regression & API integration test suite."""

from datetime import date, time

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import (
    CoverageRequirement,
    LeaveRequest,
    LeaveStatus,
    Roster,
    ShiftType,
    Skill,
    SkillRequirement,
    Staff,
    StaffSkill,
)

client = TestClient(app)


def _cleanup_test_entities(
    roster_ids: list[int],
    shift_ids: list[int],
    skill_ids: list[int],
    staff_ids: list[int],
) -> None:
    with SessionLocal() as db:
        for rid in roster_ids:
            r_obj = db.scalar(select(Roster).where(Roster.id == rid))
            if r_obj is not None:
                db.delete(r_obj)
        for sid in staff_ids:
            leaves = db.scalars(select(LeaveRequest).where(LeaveRequest.staff_id == sid)).all()
            for lv in leaves:
                db.delete(lv)
        for sh_id in shift_ids:
            st_obj = db.scalar(select(ShiftType).where(ShiftType.id == sh_id))
            if st_obj is not None:
                db.delete(st_obj)
        for sk_id in skill_ids:
            sk_obj = db.scalar(select(Skill).where(Skill.id == sk_id))
            if sk_obj is not None:
                db.delete(sk_obj)
        for sid in staff_ids:
            emp_obj = db.scalar(select(Staff).where(Staff.id == sid))
            if emp_obj is not None:
                db.delete(emp_obj)
        db.commit()


def test_sprint3_full_lifecycle_diagnostics_lock_analytics_and_repair() -> None:
    Base.metadata.create_all(bind=engine)
    created_rosters: list[int] = []
    created_shifts: list[int] = []
    created_skills: list[int] = []
    created_staff: list[int] = []

    try:
        with SessionLocal() as db:
            skill = Skill(name="S3 Certified Lead", description="Sprint 3 regression skill")
            db.add(skill)
            db.flush()
            created_skills.append(skill.id)

            day_shift = ShiftType(
                name="S3 Day Shift",
                start_time=time(8, 0),
                end_time=time(17, 0),
                break_minutes=60,
                is_night=False,
            )
            night_shift = ShiftType(
                name="S3 Night Shift",
                start_time=time(21, 0),
                end_time=time(6, 0),
                break_minutes=60,
                is_night=True,
            )
            db.add_all([day_shift, night_shift])
            db.flush()
            day_shift_id = day_shift.id
            night_shift_id = night_shift.id
            created_shifts.extend([day_shift_id, night_shift_id])

            cov_day = CoverageRequirement(shift_type_id=day_shift_id, required_staff=1)
            cov_night = CoverageRequirement(shift_type_id=night_shift_id, required_staff=1)
            db.add_all([cov_day, cov_night])
            db.flush()
            db.add(
                SkillRequirement(
                    coverage_requirement_id=cov_day.id,
                    skill_name="S3 Certified Lead",
                    required_count=1,
                )
            )

            staff_ids: list[int] = []
            for idx in range(1, 5):
                emp = Staff(
                    employee_code=f"S3-EMP-{idx:02d}",
                    full_name=f"Sprint3 Worker {idx}",
                    email=f"s3.worker{idx}@shiftcore.lk",
                    role_title="Operator",
                    hourly_rate=700.0,
                    is_active=True,
                )
                db.add(emp)
                db.flush()
                emp_id = emp.id
                created_staff.append(emp_id)
                staff_ids.append(emp_id)
                if idx <= 2:
                    db.add(StaffSkill(staff_id=emp_id, skill_id=skill.id))

            worker1_id = staff_ids[0]
            db.add(
                LeaveRequest(
                    staff_id=worker1_id,
                    leave_type="ANNUAL",
                    start_date=date(2026, 12, 22),
                    end_date=date(2026, 12, 22),
                    reason="Sprint 3 leave test",
                    status=LeaveStatus.APPROVED.value,
                )
            )
            db.commit()

        # 1. [SC-302] Locking Worker 1 on their approved leave date triggers structured SL-LOCK-01 diagnostic
        conflict_resp = client.post(
            "/api/rosters/generate",
            json={
                "start_date": "2026-12-21",
                "num_days": 7,
                "regime": "shop_and_office",
                "locked_assignments": [
                    {
                        "date": "2026-12-22",
                        "shift_type_id": day_shift_id,
                        "staff_id": worker1_id,
                    }
                ],
            },
        )
        assert conflict_resp.status_code == 200
        conflict_body = conflict_resp.json()
        assert conflict_body["status"] == "INFEASIBLE"
        assert any(d["rule_code"] == "SL-LOCK-01" for d in conflict_body["structured_diagnostics"])

        # 2. Generate valid 7-day roster and verify Worker 1 is excluded on 2026-12-22
        gen_resp = client.post(
            "/api/rosters/generate",
            json={
                "start_date": "2026-12-21",
                "num_days": 7,
                "regime": "shop_and_office",
            },
        )
        assert gen_resp.status_code == 200
        gen_body = gen_resp.json()
        assert gen_body["status"] in ("OPTIMAL", "FEASIBLE")
        assignments = gen_body["assignments"]
        assert len(assignments) >= 14
        assert not any(
            a["staff_id"] == worker1_id and a["date"] == "2026-12-22"
            for a in assignments
        )

        # 3. [SC-303] Lock an assignment via manual override endpoint
        first_item = assignments[0]
        lock_resp = client.post(
            "/api/rosters/assignments/override",
            json={
                "start_date": "2026-12-21",
                "num_days": 7,
                "regime": "shop_and_office",
                "assignments": assignments,
                "target_date": first_item["date"],
                "target_staff_id": first_item["staff_id"],
                "new_shift_type_id": first_item["shift_type_id"],
                "is_locked": True,
            },
        )
        assert lock_resp.status_code == 200
        locked_assignments = lock_resp.json()["assignments"]
        assert any(
            a["date"] == first_item["date"]
            and a["staff_id"] == first_item["staff_id"]
            and a["is_locked"] is True
            for a in locked_assignments
        )

        # 4. Save & publish roster version, then verify [SC-305] Analytics Dashboard API
        save_resp = client.post(
            "/api/rosters/versions",
            json={
                "name": "Sprint 3 Regression Roster",
                "start_date": "2026-12-21",
                "num_days": 7,
                "regime": "shop_and_office",
                "solver_status": gen_body["status"],
                "notes": "Automated Sprint 3 regression test",
                "assignments": locked_assignments,
            },
        )
        assert save_resp.status_code == 201
        saved_ver = save_resp.json()
        created_rosters.append(saved_ver["roster_id"])

        pub_resp = client.post(
            f"/api/rosters/versions/{saved_ver['id']}/publish",
            json={"published_by": "Isiwara Kumarage"},
        )
        assert pub_resp.status_code == 200
        assert pub_resp.json()["is_published"] is True

        analytics_resp = client.get(f"/api/analytics/summary?version_id={saved_ver['id']}")
        assert analytics_resp.status_code == 200
        analytics = analytics_resp.json()
        assert analytics["analyzed_version_id"] == saved_ver["id"]
        assert analytics["analyzed_is_published"] is True
        assert analytics["grand_total_cost_lkr"] > 0
        assert analytics["total_regular_hours"] > 0
        assert isinstance(analytics["staff_analytics"], list)
        assert len(analytics["staff_analytics"]) >= 4
        assert any(v["version_id"] == saved_ver["id"] for v in analytics["version_history_audit"])

        # 5. Minimal-disruption repair when an assigned worker is absent
        absent_emp_id = locked_assignments[-1]["staff_id"]
        absent_date = locked_assignments[-1]["date"]
        repair_resp = client.post(
            "/api/rosters/repair",
            json={
                "start_date": "2026-12-21",
                "num_days": 7,
                "regime": "shop_and_office",
                "existing_assignments": locked_assignments,
                "absences": [{"staff_id": absent_emp_id, "date": absent_date}],
            },
        )
        assert repair_resp.status_code == 200
        repair_body = repair_resp.json()
        assert repair_body["status"] in ("OPTIMAL", "FEASIBLE")
        assert not any(
            a["staff_id"] == absent_emp_id and a["date"] == absent_date
            for a in repair_body["assignments"]
        )
    finally:
        _cleanup_test_entities(created_rosters, created_shifts, created_skills, created_staff)

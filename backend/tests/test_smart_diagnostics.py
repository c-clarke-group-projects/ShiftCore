from datetime import time

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, ShiftType, Skill, SkillRequirement, Staff

client = TestClient(app)


def test_smart_diagnostics_pinpoints_skill_and_headcount_shortages() -> None:
    Base.metadata.create_all(bind=engine)
    created_shift_id: int | None = None
    created_skill_id: int | None = None
    created_staff_id: int | None = None

    try:
        with SessionLocal() as db:
            skill = Skill(name="Diag Machine Operator", description="Certified line operator")
            db.add(skill)
            db.flush()
            created_skill_id = skill.id

            st = ShiftType(
                name="Diag Morning Line",
                start_time=time(8, 0),
                end_time=time(17, 0),
                break_minutes=60,
                is_night=False,
            )
            db.add(st)
            db.flush()
            created_shift_id = st.id

            # Require 99 staff and 99 certified operators so it is guaranteed INFEASIBLE regardless of existing DB rows
            cov = CoverageRequirement(shift_type_id=st.id, required_staff=99)
            db.add(cov)
            db.flush()
            db.add(
                SkillRequirement(
                    coverage_requirement_id=cov.id,
                    skill_name="Diag Machine Operator",
                    required_count=99,
                )
            )

            staff = Staff(
                employee_code="EMP-D01",
                full_name="Ruwan Perera",
                email="ruwan.d01@shiftcore.lk",
                role_title="Trainee",
                hourly_rate=600.0,
                is_active=True,
            )
            db.add(staff)
            db.flush()
            created_staff_id = staff.id
            db.commit()

        resp = client.post(
            "/api/rosters/generate",
            json={"start_date": "2026-12-21", "num_days": 7, "regime": "shop_and_office"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "INFEASIBLE"
        codes = {item["rule_code"] for item in body["structured_diagnostics"]}
        assert "SL-COV-01" in codes
        assert "SL-SKILL-01" in codes
        assert all(item["suggested_action"] for item in body["structured_diagnostics"])
    finally:
        with SessionLocal() as db:
            if created_shift_id is not None:
                st_obj = db.scalar(select(ShiftType).where(ShiftType.id == created_shift_id))
                if st_obj is not None:
                    db.delete(st_obj)
            if created_skill_id is not None:
                sk_obj = db.scalar(select(Skill).where(Skill.id == created_skill_id))
                if sk_obj is not None:
                    db.delete(sk_obj)
            if created_staff_id is not None:
                emp_obj = db.scalar(select(Staff).where(Staff.id == created_staff_id))
                if emp_obj is not None:
                    db.delete(emp_obj)
            db.commit()

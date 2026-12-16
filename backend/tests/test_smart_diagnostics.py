from datetime import time

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, ShiftType, Skill, SkillRequirement, Staff

client = TestClient(app)


def test_smart_diagnostics_pinpoints_skill_and_headcount_shortages() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    try:
        with SessionLocal() as db:
            skill = Skill(name="Machine Operator", description="Certified line operator")
            db.add(skill)
            db.flush()

            st = ShiftType(
                name="Morning Line",
                start_time=time(8, 0),
                end_time=time(17, 0),
                break_minutes=60,
                is_night=False,
            )
            db.add(st)
            db.flush()

            cov = CoverageRequirement(shift_type_id=st.id, required_staff=2)
            db.add(cov)
            db.flush()
            db.add(
                SkillRequirement(
                    coverage_requirement_id=cov.id,
                    skill_name="Machine Operator",
                    required_count=1,
                )
            )

            # Only 1 uncertified staff member -> triggers both SL-COV-01 and SL-SKILL-01
            db.add(
                Staff(
                    employee_code="EMP-D01",
                    full_name="Ruwan Perera",
                    email="ruwan.d01@shiftcore.lk",
                    role_title="Trainee",
                    hourly_rate=600.0,
                    is_active=True,
                )
            )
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
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
        client.post("/api/templates/seed", json={"template_key": "supermarket"})

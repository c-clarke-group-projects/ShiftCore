from datetime import time

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db_session
from app.main import app
from app.models import Contract, CoverageRequirement, ShiftType, Staff

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


def test_generate_feasible_7day_roster_under_sl_rule_pack() -> None:
    Base.metadata.create_all(bind=engine)
    app.dependency_overrides[get_db_session] = override_get_db

    try:
        with TestingSessionLocal() as db:
            for idx in range(1, 4):
                emp = Staff(
                    employee_code=f"EMP-{idx:03d}",
                    full_name=f"Staff Member {idx}",
                    email=f"staff{idx}@shiftcore.lk",
                    role_title="Associate",
                    is_active=True,
                )
                db.add(emp)
                db.flush()
                db.add(Contract(staff_id=emp.id, max_weekly_hours=45, min_rest_hours=11))

            morning = ShiftType(
                name="Morning",
                start_time=time(8, 0),
                end_time=time(17, 0),
                break_minutes=60,
                is_night=False,
            )
            db.add(morning)
            db.flush()
            db.add(CoverageRequirement(shift_type_id=morning.id, required_staff=2))
            db.commit()

        client = TestClient(app)
        res = client.post(
            "/api/rosters/generate",
            json={
                "start_date": "2026-12-14",
                "num_days": 7,
                "regime": "shop_and_office",
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] in ("OPTIMAL", "FEASIBLE")
        assert body["rule_pack_version"] == "SL-2026-v1"
        assert body["total_assignments"] == 14
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
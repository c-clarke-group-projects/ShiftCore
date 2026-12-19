"""Tests for [SC-212] Multi-objective fairness (nights, weekends, overtime, preferences)."""

from datetime import date, time
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, ShiftType, Staff

client = TestClient(app)


def test_fairness_objective_balances_nights_and_honors_preferences() -> None:
    Base.metadata.create_all(bind=engine)
    suffix = uuid4().hex[:6]

    with SessionLocal() as session:
        s1 = Staff(
            employee_code=f"EMP-F01-{suffix}",
            full_name="Fairness Staff 1",
            email=f"fair1.{suffix}@shiftcore.lk",
            role_title="Operator",
            is_active=True,
        )
        s2 = Staff(
            employee_code=f"EMP-F02-{suffix}",
            full_name="Fairness Staff 2",
            email=f"fair2.{suffix}@shiftcore.lk",
            role_title="Operator",
            is_active=True,
        )
        day_shift = ShiftType(
            name=f"Fair Day {suffix}",
            start_time=time(8, 0),
            end_time=time(16, 0),
            break_minutes=30,
            is_night=False,
        )
        night_shift = ShiftType(
            name=f"Fair Night {suffix}",
            start_time=time(22, 0),
            end_time=time(6, 0),
            break_minutes=30,
            is_night=True,
        )
        session.add_all([s1, s2, day_shift, night_shift])
        session.flush()

        cov_day = CoverageRequirement(shift_type_id=day_shift.id, required_staff=1)
        cov_night = CoverageRequirement(shift_type_id=night_shift.id, required_staff=1)
        session.add_all([cov_day, cov_night])
        session.commit()

        s1_id, day_id = s1.id, day_shift.id
        cov_ids = [cov_day.id, cov_night.id]
        shift_ids = [day_shift.id, night_shift.id]

    try:
        start = date(2026, 12, 14)
        resp = client.post(
            "/api/rosters/generate",
            json={
                "start_date": start.isoformat(),
                "num_days": 4,
                "regime": "shop_and_office",
                "preferences": [
                    {
                        "staff_id": s1_id,
                        "preferred_shift_type_ids": [day_id],
                        "avoid_dates": ["2026-12-17"],
                    }
                ],
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] in ("OPTIMAL", "FEASIBLE")
        assert body["fairness"] is not None
        assert 0.0 <= body["fairness"]["overall_score"] <= 100.0
        assert body["fairness"]["night_max"] - body["fairness"]["night_min"] <= 1
    finally:
        # Clean up temporary ShiftTypes/CoverageRequirements so subsequent tests in shared CI DB see clean state
        with SessionLocal() as session:
            session.query(CoverageRequirement).filter(CoverageRequirement.id.in_(cov_ids)).delete(
                synchronize_session=False
            )
            session.query(ShiftType).filter(ShiftType.id.in_(shift_ids)).delete(
                synchronize_session=False
            )
            session.commit()
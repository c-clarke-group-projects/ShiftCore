feature/SC-115-roster-publish-export
import unittest
from datetime import date, time


from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from datetime import time

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db_session
from app.main import app
feature/SC-115-roster-publish-export
from app.models import (
    Roster,
    RosterVersion,
    RosterAssignment,
    ShiftType,
)


class RosterApiTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )

        Base.metadata.create_all(cls.engine)

        def override_db_session():
            with Session(cls.engine) as session:
                yield session

        app.dependency_overrides[get_db_session] = override_db_session
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def setUp(self) -> None:
        with Session(self.engine) as session:
            session.query(RosterAssignment).delete()
            session.query(RosterVersion).delete()
            session.query(Roster).delete()
            session.query(ShiftType).delete()
            session.commit()

    def create_roster(self, with_assignment: bool = True) -> dict:
        with Session(self.engine) as session:
            shift = ShiftType(
                name="Morning",
                start_time=time(8, 0),
                end_time=time(16, 0),
                break_minutes=30,
                is_night=False,
            )
            roster = Roster(
                name="Test Roster",
                start_date=date(2026, 12, 17),
                num_days=7,
            )

            session.add_all([shift, roster])
            session.flush()

            version = RosterVersion(
                roster_id=roster.id,
                version_number=1,
                solver_status="OPTIMAL",
            )
            session.add(version)
            session.flush()

            if with_assignment:
                assignment = RosterAssignment(
                    roster_version_id=version.id,
                    work_date=date(2026, 12, 17),
                    shift_type_id=shift.id,
                    staff_id=1,
                    net_minutes=450,
                    is_night=False,
                    is_locked=False,
                    diff_status="UNCHANGED",
                )
                session.add(assignment)

            session.commit()

            return {
                "roster_id": roster.id,
                "version_id": version.id,
            }

    def test_publish_roster_version(self) -> None:
        data = self.create_roster()

        response = self.client.post(
            f"/api/rosters/{data['roster_id']}/versions/"
            f"{data['version_id']}/publish",
            json={"published_by": "Admin"},
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["is_published"])
        self.assertEqual(response.json()["published_by"], "Admin")
        self.assertIsNotNone(response.json()["published_at"])

    def test_cannot_publish_same_version_twice(self) -> None:
        data = self.create_roster()

        url = (
            f"/api/rosters/{data['roster_id']}/versions/"
            f"{data['version_id']}/publish"
        )

        first = self.client.post(url, json={"published_by": "Admin"})
        second = self.client.post(url, json={"published_by": "Admin"})

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 409)

    def test_cannot_publish_empty_roster(self) -> None:
        data = self.create_roster(with_assignment=False)

        response = self.client.post(
            f"/api/rosters/{data['roster_id']}/versions/"
            f"{data['version_id']}/publish",
            json={"published_by": "Admin"},
        )

        self.assertEqual(response.status_code, 422)

    def test_list_roster_versions(self) -> None:
        data = self.create_roster()

        response = self.client.get(
            f"/api/rosters/{data['roster_id']}/versions"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 1)
        self.assertEqual(response.json()[0]["version_number"], 1)
        self.assertEqual(response.json()[0]["assignment_count"], 1)

    def test_export_roster_excel(self) -> None:
        data = self.create_roster()

        response = self.client.get(
            f"/api/rosters/{data['roster_id']}/versions/"
            f"{data['version_id']}/export/excel"
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(
            "spreadsheetml.sheet",
            response.headers["content-type"],
        )
        self.assertEqual(response.content[:2], b"PK")
    def test_export_roster_pdf(self) -> None:
        data = self.create_roster()

        response = self.client.get(
            f"/api/rosters/{data['roster_id']}/versions/"
            f"{data['version_id']}/export/pdf"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/pdf")
        self.assertTrue(response.content.startswith(b"%PDF"))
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
feature/SC-114-roster-persistence

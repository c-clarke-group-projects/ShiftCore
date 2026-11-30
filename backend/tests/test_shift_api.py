import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db_session
from app.main import app
from app.models import CoverageRequirement, ShiftType


class ShiftApiTests(unittest.TestCase):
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
            session.query(CoverageRequirement).delete()
            session.query(ShiftType).delete()
            session.commit()

    def create_shift(self, name: str = "Night") -> dict:
        response = self.client.post(
            "/api/shift-types",
            json={
                "name": name,
                "start_time": "22:00:00",
                "end_time": "06:00:00",
                "break_minutes": 30,
                "is_night": True,
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_shift_type_crud_and_duration_validation(self) -> None:
        created = self.create_shift()
        self.assertEqual(self.client.get("/api/shift-types").json()[0]["id"], created["id"])
        self.assertEqual(
            self.client.get(f"/api/shift-types/{created['id']}").status_code, 200
        )

        updated = self.client.patch(
            f"/api/shift-types/{created['id']}",
            json={"name": "Overnight"},
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["name"], "Overnight")

        invalid = self.client.patch(
            f"/api/shift-types/{created['id']}",
            json={"end_time": "22:00:00"},
        )
        self.assertEqual(invalid.status_code, 422)

        deleted = self.client.delete(f"/api/shift-types/{created['id']}")
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(
            self.client.get(f"/api/shift-types/{created['id']}").status_code, 404
        )

    def test_coverage_and_skill_requirement_crud(self) -> None:
        shift = self.create_shift()
        missing_shift = self.client.post(
            "/api/coverage-requirements",
            json={"shift_type_id": 999, "required_staff": 3},
        )
        self.assertEqual(missing_shift.status_code, 404)

        coverage = self.client.post(
            "/api/coverage-requirements",
            json={"shift_type_id": shift["id"], "required_staff": 3},
        )
        self.assertEqual(coverage.status_code, 201, coverage.text)
        coverage_id = coverage.json()["id"]

        duplicate = self.client.post(
            "/api/coverage-requirements",
            json={"shift_type_id": shift["id"], "required_staff": 2},
        )
        self.assertEqual(duplicate.status_code, 409)

        skill = self.client.post(
            f"/api/coverage-requirements/{coverage_id}/skills",
            json={"skill_name": "machine_operator", "required_count": 1},
        )
        self.assertEqual(skill.status_code, 201, skill.text)
        skill_id = skill.json()["id"]
        self.assertEqual(
            len(
                self.client.get(
                    f"/api/coverage-requirements/{coverage_id}/skills"
                ).json()
            ),
            1,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/coverage-requirements/{coverage_id}/skills/{skill_id}",
                json={"required_count": 2},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/coverage-requirements/{coverage_id}/skills/{skill_id}"
            ).status_code,
            204,
        )
        self.assertEqual(
            self.client.delete(f"/api/coverage-requirements/{coverage_id}").status_code,
            204,
        )

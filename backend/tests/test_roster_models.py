
import unittest
from datetime import date, time

from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models import (
    Roster,
    RosterAssignment,
    RosterVersion,
    ShiftType,
)


class RosterModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(cls.engine)

    @classmethod
    def tearDownClass(cls) -> None:
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def setUp(self) -> None:
        with Session(self.engine) as session:
            session.query(RosterAssignment).delete()
            session.query(RosterVersion).delete()
            session.query(Roster).delete()
            session.query(ShiftType).delete()
            session.commit()

    def create_roster(self, session: Session) -> Roster:
        roster = Roster(
            name="December Roster",
            start_date=date(2026, 12, 1),
        )
        session.add(roster)
        session.flush()
        return roster

    def create_shift(self, session: Session) -> ShiftType:
        shift = ShiftType(
            name="Morning",
            start_time=time(8, 0),
            end_time=time(16, 0),
            break_minutes=30,
            is_night=False,
        )
        session.add(shift)
        session.flush()
        return shift

    def test_roster_creation_and_defaults(self) -> None:
        with Session(self.engine) as session:
            roster = self.create_roster(session)
            session.commit()

            saved = session.get(Roster, roster.id)

            self.assertIsNotNone(saved)
            self.assertEqual(saved.name, "December Roster")
            self.assertEqual(saved.num_days, 7)
            self.assertEqual(saved.regime, "shop_and_office")
            self.assertEqual(saved.rule_pack_version, "SL-2026-v1")
            self.assertEqual(saved.status, "DRAFT")
            self.assertIsNotNone(saved.created_at)

    def test_roster_version_and_assignment_relationships(self) -> None:
        with Session(self.engine) as session:
            roster = self.create_roster(session)
            shift = self.create_shift(session)

            version = RosterVersion(
                roster=roster,
                version_number=1,
            )

            assignment = RosterAssignment(
                roster_version=version,
                shift_type=shift,
                work_date=date(2026, 12, 1),
                staff_id=101,
            )

            session.add(version)
            session.add(assignment)
            session.commit()

            self.assertEqual(len(roster.versions), 1)
            self.assertEqual(len(version.assignments), 1)
            self.assertEqual(assignment.net_minutes, 480)
            self.assertFalse(assignment.is_night)
            self.assertFalse(assignment.is_locked)
            self.assertEqual(assignment.diff_status, "UNCHANGED")

    def test_duplicate_roster_version_is_rejected(self) -> None:
        with Session(self.engine) as session:
            roster = self.create_roster(session)

            session.add_all([
                RosterVersion(roster=roster, version_number=1),
                RosterVersion(roster=roster, version_number=1),
            ])

            with self.assertRaises(IntegrityError):
                session.commit()

    def test_invalid_version_number_is_rejected(self) -> None:
        with Session(self.engine) as session:
            roster = self.create_roster(session)

            session.add(
                RosterVersion(roster=roster, version_number=0)
            )

            with self.assertRaises(IntegrityError):
                session.commit()

    def test_negative_assignment_minutes_are_rejected(self) -> None:
        with Session(self.engine) as session:
            roster = self.create_roster(session)
            shift = self.create_shift(session)

            version = RosterVersion(roster=roster)
            session.add(version)
            session.flush()

            assignment = RosterAssignment(
                roster_version=version,
                shift_type=shift,
                work_date=date(2026, 12, 1),
                staff_id=101,
                net_minutes=-10,
            )
            session.add(assignment)

            with self.assertRaises(IntegrityError):
                session.commit()

    def test_deleting_roster_cascades_to_children(self) -> None:
        with Session(self.engine) as session:
            roster = self.create_roster(session)
            shift = self.create_shift(session)

            version = RosterVersion(roster=roster)
            session.add(version)
            session.flush()

            assignment = RosterAssignment(
                roster_version=version,
                shift_type=shift,
                work_date=date(2026, 12, 1),
                staff_id=101,
            )
            session.add(assignment)
            session.commit()

            roster_id = roster.id
            session.delete(roster)
            session.commit()

            self.assertIsNone(session.get(Roster, roster_id))
            self.assertEqual(session.query(RosterVersion).count(), 0)
            self.assertEqual(session.query(RosterAssignment).count(), 0)


if __name__ == "__main__":
    unittest.main()

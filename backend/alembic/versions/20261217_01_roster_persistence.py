
"""Create roster persistence tables."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261217_01"
down_revision: Union[str, None] = "20261130_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "rosters",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("site_id", sa.Integer(), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("num_days", sa.Integer(), nullable=False),
        sa.Column("regime", sa.String(length=50), nullable=False),
        sa.Column("rule_pack_version", sa.String(length=50), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rosters_start_date", "rosters", ["start_date"])

    op.create_table(
        "roster_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("roster_id", sa.Integer(), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("solver_status", sa.String(length=32), nullable=False),
        sa.Column("fairness_score", sa.Float(), nullable=True),
        sa.Column("notes", sa.String(length=255), nullable=True),
        sa.Column("is_published", sa.Boolean(), nullable=False),
        sa.Column("published_by", sa.String(length=150), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["roster_id"], ["rosters.id"], ondelete="CASCADE"
        ),
        sa.UniqueConstraint(
            "roster_id",
            "version_number",
            name="uq_roster_version_number",
        ),
        sa.CheckConstraint(
            "version_number > 0",
            name="ck_roster_version_positive_number",
        ),
    )
    op.create_index(
        "ix_roster_versions_roster_id",
        "roster_versions",
        ["roster_id"],
    )

    op.create_table(
        "roster_assignments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("roster_version_id", sa.Integer(), nullable=False),
        sa.Column("work_date", sa.Date(), nullable=False),
        sa.Column("shift_type_id", sa.Integer(), nullable=False),
        sa.Column("staff_id", sa.Integer(), nullable=False),
        sa.Column("net_minutes", sa.Integer(), nullable=False),
        sa.Column("is_night", sa.Boolean(), nullable=False),
        sa.Column("is_locked", sa.Boolean(), nullable=False),
        sa.Column("diff_status", sa.String(length=32), nullable=False),
        sa.ForeignKeyConstraint(
            ["roster_version_id"],
            ["roster_versions.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["shift_type_id"],
            ["shift_types.id"],
        ),
        sa.UniqueConstraint(
            "roster_version_id",
            "work_date",
            "shift_type_id",
            "staff_id",
            name="uq_version_date_shift_staff",
        ),
        sa.CheckConstraint(
            "net_minutes >= 0",
            name="ck_roster_assignment_nonnegative_minutes",
        ),
    )
    op.create_index(
        "ix_roster_assignments_roster_version_id",
        "roster_assignments",
        ["roster_version_id"],
    )
    op.create_index(
        "ix_roster_assignments_work_date",
        "roster_assignments",
        ["work_date"],
    )
    op.create_index(
        "ix_roster_assignments_staff_id",
        "roster_assignments",
        ["staff_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_roster_assignments_staff_id",
        table_name="roster_assignments",
    )
    op.drop_index(
        "ix_roster_assignments_work_date",
        table_name="roster_assignments",
    )
    op.drop_index(
        "ix_roster_assignments_roster_version_id",
        table_name="roster_assignments",
    )
    op.drop_table("roster_assignments")

    op.drop_index(
        "ix_roster_versions_roster_id",
        table_name="roster_versions",
    )
    op.drop_table("roster_versions")

    op.drop_index("ix_rosters_start_date", table_name="rosters")
    op.drop_table("rosters")

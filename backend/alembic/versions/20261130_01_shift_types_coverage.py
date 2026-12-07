"""Create shift types and their coverage/skill requirements."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261130_01"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "shift_types",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("break_minutes", sa.Integer(), nullable=False),
        sa.Column("is_night", sa.Boolean(), nullable=False),
        sa.CheckConstraint(
            "start_time <> end_time", name="ck_shift_types_distinct_times"
        ),
        sa.CheckConstraint(
            "break_minutes >= 0", name="ck_shift_types_nonnegative_break"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "coverage_requirements",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("shift_type_id", sa.Integer(), nullable=False),
        sa.Column("required_staff", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "required_staff >= 0", name="ck_coverage_nonnegative_staff"
        ),
        sa.ForeignKeyConstraint(
            ["shift_type_id"], ["shift_types.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("shift_type_id"),
    )
    op.create_table(
        "skill_requirements",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("coverage_requirement_id", sa.Integer(), nullable=False),
        sa.Column("skill_name", sa.String(length=80), nullable=False),
        sa.Column("required_count", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "required_count > 0", name="ck_skill_requirements_positive_count"
        ),
        sa.ForeignKeyConstraint(
            ["coverage_requirement_id"],
            ["coverage_requirements.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "coverage_requirement_id", "skill_name", name="uq_coverage_skill_name"
        ),
    )
    op.create_index(
        "ix_skill_requirements_coverage_requirement_id",
        "skill_requirements",
        ["coverage_requirement_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_skill_requirements_coverage_requirement_id",
        table_name="skill_requirements",
    )
    op.drop_table("skill_requirements")
    op.drop_table("coverage_requirements")
    op.drop_table("shift_types")

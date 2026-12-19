
"""Create leave requests table."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261217_02"
down_revision: Union[str, None] = "20261217_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "leave_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("staff_id", sa.Integer(), nullable=False),
        sa.Column("request_type", sa.String(20), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column(
            "status",
            sa.String(20),
            nullable=False,
            server_default="PENDING",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "start_date <= end_date",
            name="ck_leave_request_valid_dates",
        ),
        sa.CheckConstraint(
            "request_type IN ('LEAVE', 'UNAVAILABILITY')",
            name="ck_leave_request_type",
        ),
    )

    op.create_index(
        "ix_leave_requests_staff_id",
        "leave_requests",
        ["staff_id"],
    )

    op.create_index(
        "ix_leave_requests_start_date",
        "leave_requests",
        ["start_date"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_leave_requests_start_date",
        table_name="leave_requests",
    )
    op.drop_index(
        "ix_leave_requests_staff_id",
        table_name="leave_requests",
    )
    op.drop_table("leave_requests")

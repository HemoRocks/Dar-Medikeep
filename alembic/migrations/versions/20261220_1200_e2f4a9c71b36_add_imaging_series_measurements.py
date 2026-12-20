"""saved DICOM viewer measurements per user and series

Revision ID: e2f4a9c71b36
Revises: 0b480f4d1d90
Create Date: 2026-12-20 12:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

revision = "e2f4a9c71b36"
down_revision = "0b480f4d1d90"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "imaging_series_measurements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "series_id",
            sa.Integer(),
            sa.ForeignKey("imaging_series.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("measurements", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint(
            "user_id",
            "series_id",
            name="uq_imaging_series_measurements_user_series",
        ),
    )
    op.create_index(
        "idx_imaging_series_measurements_series_id",
        "imaging_series_measurements",
        ["series_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "idx_imaging_series_measurements_series_id",
        table_name="imaging_series_measurements",
    )
    op.drop_table("imaging_series_measurements")

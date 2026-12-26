"""Merge Dar measurements and upstream vitals

Revision ID: 4f9c680ae363
Revises: e2f4a9c71b36, cb7e3ce9839d
Create Date: 2026-12-26 18:39:31.417496

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '4f9c680ae363'
down_revision = ('e2f4a9c71b36', 'cb7e3ce9839d')
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

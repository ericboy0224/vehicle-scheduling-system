from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    schedule_versions = op.create_table(
        "schedule_versions",
        sa.Column("row_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("version", sa.BigInteger(), nullable=False),
        sa.CheckConstraint("row_id = 1", name=op.f("ck_schedule_versions_row_id_single")),
        sa.CheckConstraint("version >= 0", name=op.f("ck_schedule_versions_version_range")),
        sa.PrimaryKeyConstraint("row_id", name=op.f("pk_schedule_versions")),
    )
    op.bulk_insert(schedule_versions, [{"row_id": 1, "version": 0}])


def downgrade() -> None:
    op.drop_table("schedule_versions")

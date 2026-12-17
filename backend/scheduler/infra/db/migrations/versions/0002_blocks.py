from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    blocks = op.create_table(
        "blocks",
        sa.Column("block_id", sa.Text(), nullable=False),
        sa.Column("traversal_time_s", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "traversal_time_s BETWEEN 1 AND 3600",
            name=op.f("ck_blocks_traversal_time_s_range"),
        ),
        sa.PrimaryKeyConstraint("block_id", name=op.f("pk_blocks")),
    )
    op.bulk_insert(
        blocks,
        [{"block_id": f"B{number}", "traversal_time_s": 30} for number in range(1, 15)],
    )


def downgrade() -> None:
    op.drop_table("blocks")

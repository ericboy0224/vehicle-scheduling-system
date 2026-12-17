from collections.abc import Sequence

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

KNOWN_BLOCK_IDS = ", ".join(f"'B{number}'" for number in range(1, 15))


def upgrade() -> None:
    op.create_check_constraint(
        op.f("ck_blocks_block_id_known"), "blocks", f"block_id IN ({KNOWN_BLOCK_IDS})"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_blocks_block_id_known"), "blocks", type_="check")

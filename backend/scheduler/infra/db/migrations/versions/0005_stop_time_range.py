from collections.abc import Sequence

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

STOP_TIME_RANGE = op.f("ck_path_nodes_stop_time_s_range")


def upgrade() -> None:
    op.drop_constraint(STOP_TIME_RANGE, "path_nodes", type_="check")
    op.create_check_constraint(STOP_TIME_RANGE, "path_nodes", "stop_time_s BETWEEN 0 AND 3600")


def downgrade() -> None:
    op.drop_constraint(STOP_TIME_RANGE, "path_nodes", type_="check")
    op.create_check_constraint(STOP_TIME_RANGE, "path_nodes", "stop_time_s >= 0")

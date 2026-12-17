from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "services",
        sa.Column("service_id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("vehicle_id", sa.Text(), nullable=False),
        sa.Column("start_s", sa.Integer(), nullable=False),
        sa.CheckConstraint("vehicle_id ~ '^V[0-9]+$'", name=op.f("ck_services_vehicle_id_format")),
        sa.CheckConstraint("start_s BETWEEN 0 AND 86399", name=op.f("ck_services_start_s_range")),
        sa.PrimaryKeyConstraint("service_id", name=op.f("pk_services")),
    )
    op.create_table(
        "path_nodes",
        sa.Column("service_id", sa.Integer(), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("node_id", sa.Text(), nullable=False),
        sa.Column("stop_time_s", sa.Integer(), nullable=True),
        sa.CheckConstraint(
            "(node_id LIKE 'P%') = (stop_time_s IS NOT NULL)",
            name=op.f("ck_path_nodes_stop_time_s_at_platform"),
        ),
        sa.CheckConstraint("stop_time_s >= 0", name=op.f("ck_path_nodes_stop_time_s_range")),
        sa.ForeignKeyConstraint(
            ["service_id"],
            ["services.service_id"],
            name=op.f("fk_path_nodes_service_id_services"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("service_id", "seq", name=op.f("pk_path_nodes")),
    )


def downgrade() -> None:
    op.drop_table("path_nodes")
    op.drop_table("services")

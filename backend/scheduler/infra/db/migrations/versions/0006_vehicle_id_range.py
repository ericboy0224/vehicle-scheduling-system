from collections.abc import Sequence

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

VEHICLE_ID_FORMAT = op.f("ck_services_vehicle_id_format")


def upgrade() -> None:
    op.drop_constraint(VEHICLE_ID_FORMAT, "services", type_="check")
    op.create_check_constraint(VEHICLE_ID_FORMAT, "services", "vehicle_id ~ '^V[1-9][0-9]{0,8}$'")


def downgrade() -> None:
    op.drop_constraint(VEHICLE_ID_FORMAT, "services", type_="check")
    op.create_check_constraint(VEHICLE_ID_FORMAT, "services", "vehicle_id ~ '^V[0-9]+$'")

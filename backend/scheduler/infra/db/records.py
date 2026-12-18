from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Identity, Text
from sqlalchemy.orm import Mapped, mapped_column

from scheduler.domain.track.track_map import BLOCKS
from scheduler.infra.db.base import RecordBase

KNOWN_BLOCK_IDS = ", ".join(f"'{block_id}'" for block_id in BLOCKS)


class BlockRecord(RecordBase):
    __tablename__ = "blocks"
    __table_args__ = (
        CheckConstraint(f"block_id IN ({KNOWN_BLOCK_IDS})", name="block_id_known"),
        CheckConstraint("traversal_time_s BETWEEN 1 AND 3600", name="traversal_time_s_range"),
    )

    block_id: Mapped[str] = mapped_column(Text, primary_key=True)
    traversal_time_s: Mapped[int]


class ServiceRecord(RecordBase):
    __tablename__ = "services"
    __table_args__ = (
        CheckConstraint("vehicle_id ~ '^V[1-9][0-9]{0,8}$'", name="vehicle_id_format"),
        CheckConstraint("start_s BETWEEN 0 AND 86399", name="start_s_range"),
    )

    service_id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    vehicle_id: Mapped[str] = mapped_column(Text)
    start_s: Mapped[int]


class PathNodeRecord(RecordBase):
    __tablename__ = "path_nodes"
    __table_args__ = (
        CheckConstraint(
            "(node_id LIKE 'P%') = (stop_time_s IS NOT NULL)", name="stop_time_s_at_platform"
        ),
        CheckConstraint("stop_time_s BETWEEN 0 AND 3600", name="stop_time_s_range"),
    )

    service_id: Mapped[int] = mapped_column(
        ForeignKey("services.service_id", ondelete="CASCADE"), primary_key=True
    )
    seq: Mapped[int] = mapped_column(primary_key=True)
    node_id: Mapped[str] = mapped_column(Text)
    stop_time_s: Mapped[int | None]


class ScheduleVersionRecord(RecordBase):
    __tablename__ = "schedule_versions"
    __table_args__ = (
        CheckConstraint("row_id = 1", name="row_id_single"),
        CheckConstraint("version >= 0", name="version_range"),
    )

    row_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    version: Mapped[int] = mapped_column(BigInteger)

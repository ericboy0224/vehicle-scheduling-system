from sqlalchemy import CheckConstraint, Text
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

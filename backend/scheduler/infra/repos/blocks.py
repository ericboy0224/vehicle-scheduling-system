from sqlalchemy import select
from sqlalchemy.orm import Session

from scheduler.domain.track.block import Block
from scheduler.infra.db.records import BlockRecord


class SqlBlockRepo:
    def __init__(self, session: Session) -> None:
        self._session = session

    def list_all(self) -> list[Block]:
        return [_to_block(record) for record in self._session.scalars(select(BlockRecord))]

    def save_all(self, blocks: list[Block]) -> None:
        for block in blocks:
            self._session.merge(BlockRecord(**block.model_dump()))


def _to_block(record: BlockRecord) -> Block:
    return Block(block_id=record.block_id, traversal_time_s=record.traversal_time_s)

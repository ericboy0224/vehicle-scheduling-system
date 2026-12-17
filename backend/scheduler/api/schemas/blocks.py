from pydantic import BaseModel

from scheduler.api.schemas.services import Service
from scheduler.domain.conflicts.conflict import Conflict
from scheduler.domain.track.block import Block, TraversalTime


class TraversalTimeChange(BaseModel):
    block_id: str
    traversal_time_s: TraversalTime

    def to_block(self) -> Block:
        return Block(block_id=self.block_id, traversal_time_s=self.traversal_time_s)


class TraversalTimeChanges(BaseModel):
    changes: list[TraversalTimeChange]

    def to_blocks(self) -> list[Block]:
        return [change.to_block() for change in self.changes]


class ServiceTimeChange(BaseModel):
    before: Service
    after: Service


class Impact(BaseModel):
    changes: list[TraversalTimeChange]
    conflicts: list[Conflict]
    services: list[ServiceTimeChange]

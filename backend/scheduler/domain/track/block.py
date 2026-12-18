from collections.abc import Sequence
from typing import Annotated

from pydantic import BaseModel, Field

from scheduler.domain.track.track_map import BLOCKS

MIN_TRAVERSAL_TIME_S = 1
MAX_TRAVERSAL_TIME_S = 3600

TraversalTime = Annotated[int, Field(strict=True, ge=MIN_TRAVERSAL_TIME_S, le=MAX_TRAVERSAL_TIME_S)]


class Block(BaseModel):
    block_id: str
    traversal_time_s: TraversalTime


def traversal_times_by_block(blocks: Sequence[Block]) -> dict[str, int]:
    return {block.block_id: block.traversal_time_s for block in blocks}


class UnknownBlockError(Exception):
    def __init__(self, block_id: str, position: int) -> None:
        super().__init__(f"Block {block_id} does not exist.")
        self.block_id = block_id
        self.position = position


class DuplicateBlockError(Exception):
    def __init__(self, block_id: str, position: int) -> None:
        super().__init__(f"Block {block_id} has more than one traversal time change.")
        self.block_id = block_id
        self.position = position


class EmptyChangesError(Exception):
    def __init__(self) -> None:
        super().__init__("The list of traversal time changes is empty.")


def check_traversal_time_changes(changes: Sequence[Block]) -> None:
    if not changes:
        raise EmptyChangesError
    seen: set[str] = set()
    for position, change in enumerate(changes):
        if change.block_id not in BLOCKS:
            raise UnknownBlockError(change.block_id, position)
        if change.block_id in seen:
            raise DuplicateBlockError(change.block_id, position)
        seen.add(change.block_id)

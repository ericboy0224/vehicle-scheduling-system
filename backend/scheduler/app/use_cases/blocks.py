from scheduler.app.ports import UnitOfWork
from scheduler.domain.conflicts.conflict import Conflict, detect_conflicts
from scheduler.domain.track.block import Block, check_traversal_time_changes
from scheduler.domain.track.track_map import BLOCKS


def list_blocks(unit_of_work: UnitOfWork) -> list[Block]:
    return sorted(unit_of_work.blocks.list_all(), key=lambda block: BLOCKS.index(block.block_id))


def dry_run_traversal_times(unit_of_work: UnitOfWork, changes: list[Block]) -> list[Conflict]:
    check_traversal_time_changes(changes)
    current = {block.block_id: block.traversal_time_s for block in unit_of_work.blocks.list_all()}
    changed = {change.block_id: change.traversal_time_s for change in changes}
    before = detect_conflicts(current)
    after = detect_conflicts({**current, **changed})
    return [conflict for conflict in after if conflict not in before]


def change_traversal_times(unit_of_work: UnitOfWork, changes: list[Block]) -> list[Block]:
    check_traversal_time_changes(changes)
    unit_of_work.blocks.save_all(changes)
    unit_of_work.commit()
    return list_blocks(unit_of_work)

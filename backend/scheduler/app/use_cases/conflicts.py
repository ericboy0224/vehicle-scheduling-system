from scheduler.app.ports import UnitOfWork
from scheduler.domain.conflicts.conflict import Conflict, detect_conflicts
from scheduler.domain.track.block import traversal_times_by_block


def list_conflicts(unit_of_work: UnitOfWork) -> list[Conflict]:
    traversal_times = traversal_times_by_block(unit_of_work.blocks.list_all())
    conflicts = detect_conflicts(unit_of_work.services.list_all(), traversal_times)
    return sorted(conflicts, key=lambda conflict: conflict.start_s)

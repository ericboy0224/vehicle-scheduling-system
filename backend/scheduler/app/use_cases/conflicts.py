from scheduler.app.ports import UnitOfWork
from scheduler.domain.conflicts.conflict import Conflict, detect_conflicts


def list_conflicts(unit_of_work: UnitOfWork) -> list[Conflict]:
    traversal_times = {
        block.block_id: block.traversal_time_s for block in unit_of_work.blocks.list_all()
    }
    conflicts = detect_conflicts(unit_of_work.services.list_all(), traversal_times)
    return sorted(conflicts, key=lambda conflict: conflict.start_s)

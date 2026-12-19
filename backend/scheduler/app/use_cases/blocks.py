from scheduler.app.ports import UnitOfWork
from scheduler.domain.conflicts.conflict import (
    Conflict,
    NewConflictError,
    detect_conflicts,
    errors,
    new_conflicts,
)
from scheduler.domain.schedule.service import TimedService, time_service
from scheduler.domain.track.block import (
    Block,
    check_traversal_time_changes,
    traversal_times_by_block,
)
from scheduler.domain.track.track_map import BLOCKS


def list_blocks(unit_of_work: UnitOfWork) -> list[Block]:
    return sorted(unit_of_work.blocks.list_all(), key=lambda block: BLOCKS.index(block.block_id))


ServiceTimeChange = tuple[TimedService, TimedService]


def dry_run_traversal_times(
    unit_of_work: UnitOfWork, changes: list[Block]
) -> tuple[list[Block], list[Conflict], list[ServiceTimeChange]]:
    check_traversal_time_changes(changes)
    current = traversal_times_by_block(unit_of_work.blocks.list_all())
    changes = [
        change for change in changes if current.get(change.block_id) != change.traversal_time_s
    ]
    changed = traversal_times_by_block(changes)
    proposed = {**current, **changed}
    services = unit_of_work.services.list_all()
    paths = {service.service_id: {node.node_id for node in service.path} for service in services}
    added = new_conflicts(detect_conflicts(services, current), detect_conflicts(services, proposed))
    conflicts = [
        conflict.model_copy(
            update={
                "block_ids": [
                    block_id
                    for block_id in BLOCKS
                    if block_id in changed
                    and any(block_id in paths[service_id] for service_id in conflict.service_ids)
                ]
            }
        )
        for conflict in added
    ]
    retimed = [
        (before, after)
        for service in services
        if (before := time_service(service, current)) != (after := time_service(service, proposed))
    ]
    retimed.sort(key=lambda change: (change[0].start_s, change[0].service_id or 0))
    return changes, conflicts, retimed


def change_traversal_times(unit_of_work: UnitOfWork, changes: list[Block]) -> list[Block]:
    check_traversal_time_changes(changes)
    unit_of_work.lock_schedule()
    changes, conflicts, _ = dry_run_traversal_times(unit_of_work, changes)
    if blocking := errors(conflicts):
        raise NewConflictError(blocking)
    unit_of_work.blocks.save_all(changes)
    saved = list_blocks(unit_of_work)
    unit_of_work.commit()
    return saved

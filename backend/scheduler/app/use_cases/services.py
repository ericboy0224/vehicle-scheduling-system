from scheduler.app.ports import UnitOfWork
from scheduler.domain.conflicts.conflict import (
    Conflict,
    NewConflictError,
    detect_conflicts,
    errors,
    new_conflicts,
)
from scheduler.domain.schedule.service import (
    Service,
    ServiceInput,
    TimedService,
    UnknownServiceError,
    time_service,
)
from scheduler.domain.track.adjacency import check_path
from scheduler.domain.track.block import traversal_times_by_block


def list_services(unit_of_work: UnitOfWork) -> list[TimedService]:
    traversal_times = traversal_times_by_block(unit_of_work.blocks.list_all())
    timed = [time_service(service, traversal_times) for service in unit_of_work.services.list_all()]
    return sorted(timed, key=lambda service: (service.start_s, service.service_id or 0))


def get_service(unit_of_work: UnitOfWork, service_id: int) -> TimedService:
    service = unit_of_work.services.get(service_id)
    if service is None:
        raise UnknownServiceError(service_id)
    return time_service(service, traversal_times_by_block(unit_of_work.blocks.list_all()))


def dry_run_service_change(
    unit_of_work: UnitOfWork, replaces: int | None, service: ServiceInput | None
) -> tuple[TimedService | None, list[Conflict]]:
    if service is not None:
        check_path([node.node_id for node in service.path])
    current = unit_of_work.services.list_all()
    if replaces is not None and all(existing.service_id != replaces for existing in current):
        raise UnknownServiceError(replaces)
    changed = None if service is None else Service(**service.model_dump(), service_id=replaces)
    after = [existing for existing in current if existing.service_id != replaces]
    if changed is not None:
        after.append(changed)
    traversal_times = traversal_times_by_block(unit_of_work.blocks.list_all())
    conflicts = new_conflicts(
        detect_conflicts(current, traversal_times), detect_conflicts(after, traversal_times)
    )
    return (None if changed is None else time_service(changed, traversal_times)), conflicts


def _reject_new_conflicts(
    unit_of_work: UnitOfWork, replaces: int | None, service: ServiceInput | None
) -> None:
    if service is not None:
        check_path([node.node_id for node in service.path])
    unit_of_work.lock_schedule()
    _, conflicts = dry_run_service_change(unit_of_work, replaces, service)
    if blocking := errors(conflicts):
        raise NewConflictError(blocking)


def create_service(unit_of_work: UnitOfWork, service: ServiceInput) -> TimedService:
    _reject_new_conflicts(unit_of_work, None, service)
    created = get_service(unit_of_work, unit_of_work.services.add(service))
    unit_of_work.commit()
    return created


def update_service(
    unit_of_work: UnitOfWork, service_id: int, service: ServiceInput
) -> TimedService:
    _reject_new_conflicts(unit_of_work, service_id, service)
    unit_of_work.services.replace(service_id, service)
    updated = get_service(unit_of_work, service_id)
    unit_of_work.commit()
    return updated


def delete_service(unit_of_work: UnitOfWork, service_id: int) -> None:
    _reject_new_conflicts(unit_of_work, service_id, None)
    unit_of_work.services.delete(service_id)
    unit_of_work.commit()

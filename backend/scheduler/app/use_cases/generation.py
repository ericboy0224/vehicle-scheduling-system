from scheduler.app.ports import ScheduleEvents, UnitOfWork
from scheduler.app.use_cases.services import list_services
from scheduler.domain.conflicts.conflict import NewConflictError, detect_conflicts
from scheduler.domain.generation.generation import (
    GenerationInput,
    GenerationPreview,
    generate,
    minimum_interval,
)
from scheduler.domain.schedule.service import ServiceInput, TimedService


class ScheduleChangedError(Exception):
    def __init__(self) -> None:
        super().__init__(
            "The schedule or a traversal time changed after the preview. Preview again."
        )


def _traversal_times(unit_of_work: UnitOfWork) -> dict[str, int]:
    return {block.block_id: block.traversal_time_s for block in unit_of_work.blocks.list_all()}


def read_minimum_interval(unit_of_work: UnitOfWork) -> int:
    return minimum_interval(_traversal_times(unit_of_work))


def dry_run_generation(
    unit_of_work: UnitOfWork, request: GenerationInput
) -> tuple[GenerationPreview, int]:
    preview = generate(request, _traversal_times(unit_of_work))
    return preview, len(unit_of_work.services.list_all())


def apply_generation(
    unit_of_work: UnitOfWork, events: ScheduleEvents, request: GenerationInput, version: str
) -> list[TimedService]:
    unit_of_work.lock_schedule()
    traversal_times = _traversal_times(unit_of_work)
    preview = generate(request, traversal_times)
    if preview.conflicts:
        raise NewConflictError(preview.conflicts)
    unit_of_work.services.delete_all()
    for service in preview.services:
        unit_of_work.services.add(ServiceInput.model_validate(service.model_dump()))
    conflicts = detect_conflicts(unit_of_work.services.list_all(), traversal_times)
    if conflicts:
        raise NewConflictError(conflicts)
    if events.version() != version:
        raise ScheduleChangedError
    saved = list_services(unit_of_work)
    unit_of_work.commit()
    return saved

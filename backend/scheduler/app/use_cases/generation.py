from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases.services import list_services
from scheduler.domain.conflicts.conflict import NewConflictError, detect_conflicts, errors
from scheduler.domain.generation.generation import (
    GenerationInput,
    GenerationPreview,
    generate,
    minimum_interval,
)
from scheduler.domain.schedule.service import ServiceInput, TimedService
from scheduler.domain.track.block import traversal_times_by_block


class ScheduleChangedError(Exception):
    def __init__(self) -> None:
        super().__init__(
            "The schedule or a traversal time changed after the preview. Preview again."
        )


def read_minimum_interval(unit_of_work: UnitOfWork) -> int:
    return minimum_interval(traversal_times_by_block(unit_of_work.blocks.list_all()))


def dry_run_generation(
    unit_of_work: UnitOfWork, request: GenerationInput
) -> tuple[GenerationPreview, int]:
    preview = generate(request, traversal_times_by_block(unit_of_work.blocks.list_all()))
    return preview, len(unit_of_work.services.list_all())


def apply_generation(
    unit_of_work: UnitOfWork, request: GenerationInput, version: str
) -> list[TimedService]:
    unit_of_work.lock_schedule()
    if unit_of_work.schedule_version() != version:
        raise ScheduleChangedError
    traversal_times = traversal_times_by_block(unit_of_work.blocks.list_all())
    preview = generate(request, traversal_times)
    if blocking := errors(preview.conflicts):
        raise NewConflictError(blocking)
    unit_of_work.services.delete_all()
    for service in preview.services:
        unit_of_work.services.add(ServiceInput.model_validate(service.model_dump()))
    if blocking := errors(detect_conflicts(unit_of_work.services.list_all(), traversal_times)):
        raise NewConflictError(blocking)
    saved = list_services(unit_of_work)
    unit_of_work.commit()
    return saved

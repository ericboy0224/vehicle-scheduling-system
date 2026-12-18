from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from scheduler.api import deps
from scheduler.api.routers.services import SCHEDULE_VERSION_HEADER, SCHEDULE_VERSION_RESPONSES
from scheduler.api.schemas.errors import SERVER_ERROR_RESPONSES, error_responses
from scheduler.api.schemas.generation import GenerationPreview, MinimumInterval, ScheduleGeneration
from scheduler.api.schemas.services import Service
from scheduler.app.ports import ScheduleEvents, UnitOfWork
from scheduler.app.use_cases import generation
from scheduler.domain.generation.generation import GenerationInput

router = APIRouter(
    prefix="/schedule-generations", tags=["schedule-generations"], responses=SERVER_ERROR_RESPONSES
)

CurrentUnitOfWork = Annotated[UnitOfWork, Depends(deps.unit_of_work)]
CurrentEvents = Annotated[ScheduleEvents, Depends(deps.schedule_events)]


@router.get("/minimum-interval", responses=SCHEDULE_VERSION_RESPONSES)
def read_minimum_interval(
    unit_of_work: CurrentUnitOfWork, events: CurrentEvents, response: Response
) -> MinimumInterval:
    response.headers[SCHEDULE_VERSION_HEADER] = events.version()
    return MinimumInterval(minimum_interval_s=generation.read_minimum_interval(unit_of_work))


@router.post("/dry-run", responses={**SCHEDULE_VERSION_RESPONSES, **error_responses(422)})
def dry_run_schedule_generation(
    body: GenerationInput,
    unit_of_work: CurrentUnitOfWork,
    events: CurrentEvents,
    response: Response,
) -> GenerationPreview:
    response.headers[SCHEDULE_VERSION_HEADER] = events.version()
    preview, removed = generation.dry_run_generation(unit_of_work, body)
    return GenerationPreview(**preview.model_dump(), removed_service_count=removed)


@router.post("", status_code=status.HTTP_201_CREATED, responses=error_responses(409, 422))
def apply_schedule_generation(
    body: ScheduleGeneration, unit_of_work: CurrentUnitOfWork, events: CurrentEvents
) -> list[Service]:
    request = GenerationInput.model_validate(body.model_dump())
    saved = generation.apply_generation(unit_of_work, events, request, body.schedule_version)
    return [Service.model_validate(service.model_dump()) for service in saved]

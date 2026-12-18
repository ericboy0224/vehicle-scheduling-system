from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response, status

from scheduler.api import deps
from scheduler.api.errors import service_fields
from scheduler.api.schemas.errors import SERVER_ERROR_RESPONSES, error_responses
from scheduler.api.schemas.services import Service, ServiceChange, ServiceImpact
from scheduler.app.ports import ScheduleEvents, UnitOfWork
from scheduler.app.use_cases import services
from scheduler.domain.schedule.service import ServiceInput

router = APIRouter(prefix="/services", tags=["services"], responses=SERVER_ERROR_RESPONSES)

CurrentUnitOfWork = Annotated[UnitOfWork, Depends(deps.unit_of_work)]
SCHEDULE_VERSION_HEADER = "Schedule-Version"
SCHEDULE_VERSION_RESPONSES: dict[int | str, dict[str, Any]] = {
    200: {
        "headers": {
            SCHEDULE_VERSION_HEADER: {
                "description": "The schedule version before the read.",
                "schema": {"type": "string"},
            }
        }
    }
}


@router.get("", responses=SCHEDULE_VERSION_RESPONSES)
def list_services(
    unit_of_work: CurrentUnitOfWork,
    events: Annotated[ScheduleEvents, Depends(deps.schedule_events)],
    response: Response,
) -> list[Service]:
    response.headers[SCHEDULE_VERSION_HEADER] = events.version()
    return [
        Service.model_validate(service.model_dump())
        for service in services.list_services(unit_of_work)
    ]


@router.get("/{service_id}", responses=error_responses(404, 422))
def get_service(service_id: int, unit_of_work: CurrentUnitOfWork) -> Service:
    with service_fields(path="path", service_id="service_id"):
        service = services.get_service(unit_of_work, service_id)
    return Service.model_validate(service.model_dump())


@router.post("/dry-run", responses=error_responses(404, 422))
def dry_run_service_change(body: ServiceChange, unit_of_work: CurrentUnitOfWork) -> ServiceImpact:
    with service_fields(path="service.path", service_id="replaces"):
        service, conflicts = services.dry_run_service_change(
            unit_of_work, body.replaces, body.service
        )
    return ServiceImpact(service=service, conflicts=conflicts)


@router.post("", status_code=status.HTTP_201_CREATED, responses=error_responses(409, 422))
def create_service(body: ServiceInput, unit_of_work: CurrentUnitOfWork) -> Service:
    with service_fields(path="path", service_id="service_id"):
        service = services.create_service(unit_of_work, body)
    return Service.model_validate(service.model_dump())


@router.put("/{service_id}", responses=error_responses(404, 409, 422))
def update_service(service_id: int, body: ServiceInput, unit_of_work: CurrentUnitOfWork) -> Service:
    with service_fields(path="path", service_id="service_id"):
        service = services.update_service(unit_of_work, service_id, body)
    return Service.model_validate(service.model_dump())


@router.delete(
    "/{service_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(404, 409, 422),
)
def delete_service(service_id: int, unit_of_work: CurrentUnitOfWork) -> None:
    with service_fields(path="path", service_id="service_id"):
        services.delete_service(unit_of_work, service_id)

from typing import Annotated

from fastapi import APIRouter, Depends, Response

from scheduler.api import deps
from scheduler.api.schedule_version import SCHEDULE_VERSION_RESPONSES, send_schedule_version
from scheduler.api.schemas.errors import SERVER_ERROR_RESPONSES
from scheduler.api.schemas.timeline import Timeline, VehicleTimeline
from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases import timeline

router = APIRouter(prefix="/timeline", tags=["timeline"], responses=SERVER_ERROR_RESPONSES)


@router.get("", responses=SCHEDULE_VERSION_RESPONSES)
def read_timeline(
    unit_of_work: Annotated[UnitOfWork, Depends(deps.unit_of_work)],
    response: Response,
) -> Timeline:
    send_schedule_version(response, unit_of_work)
    vehicles, conflicts = timeline.read_timeline(unit_of_work)
    return Timeline(
        vehicles=[VehicleTimeline.of(vehicle) for vehicle in vehicles], conflicts=conflicts
    )

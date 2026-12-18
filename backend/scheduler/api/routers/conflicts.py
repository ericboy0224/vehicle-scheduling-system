from typing import Annotated

from fastapi import APIRouter, Depends, Response

from scheduler.api import deps
from scheduler.api.routers.services import SCHEDULE_VERSION_HEADER, SCHEDULE_VERSION_RESPONSES
from scheduler.api.schemas.errors import SERVER_ERROR_RESPONSES
from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases import conflicts
from scheduler.domain.conflicts.conflict import Conflict

router = APIRouter(prefix="/conflicts", tags=["conflicts"], responses=SERVER_ERROR_RESPONSES)


@router.get("", responses=SCHEDULE_VERSION_RESPONSES)
def list_conflicts(
    unit_of_work: Annotated[UnitOfWork, Depends(deps.unit_of_work)],
    response: Response,
) -> list[Conflict]:
    response.headers[SCHEDULE_VERSION_HEADER] = unit_of_work.schedule_version()
    return conflicts.list_conflicts(unit_of_work)

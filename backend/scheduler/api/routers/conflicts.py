from typing import Annotated

from fastapi import APIRouter, Depends

from scheduler.api import deps
from scheduler.api.schemas.errors import SERVER_ERROR_RESPONSES
from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases import conflicts
from scheduler.domain.conflicts.conflict import Conflict

router = APIRouter(prefix="/conflicts", tags=["conflicts"], responses=SERVER_ERROR_RESPONSES)


@router.get("")
def list_conflicts(
    unit_of_work: Annotated[UnitOfWork, Depends(deps.unit_of_work)],
) -> list[Conflict]:
    return conflicts.list_conflicts(unit_of_work)

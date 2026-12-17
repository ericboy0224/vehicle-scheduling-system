from typing import Annotated

from fastapi import APIRouter, Depends

from scheduler.api import deps
from scheduler.api.schemas.blocks import Impact, TraversalTimeChanges
from scheduler.api.schemas.errors import (
    ERROR_RESPONSES,
    SERVER_ERROR_RESPONSES,
    error_responses,
)
from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases import blocks
from scheduler.domain.track.block import Block

router = APIRouter(prefix="/blocks", tags=["blocks"], responses=SERVER_ERROR_RESPONSES)

CurrentUnitOfWork = Annotated[UnitOfWork, Depends(deps.unit_of_work)]


@router.get("")
def list_blocks(unit_of_work: CurrentUnitOfWork) -> list[Block]:
    return blocks.list_blocks(unit_of_work)


@router.post("/dry-run", responses=ERROR_RESPONSES)
def dry_run_traversal_times(body: TraversalTimeChanges, unit_of_work: CurrentUnitOfWork) -> Impact:
    changes, conflicts, retimed = blocks.dry_run_traversal_times(unit_of_work, body.to_blocks())
    return Impact.model_validate(
        {
            "changes": [change.model_dump() for change in changes],
            "conflicts": conflicts,
            "services": [
                {"before": before.model_dump(), "after": after.model_dump()}
                for before, after in retimed
            ],
        }
    )


@router.put("", responses=error_responses(404, 409, 422))
def change_traversal_times(
    body: TraversalTimeChanges, unit_of_work: CurrentUnitOfWork
) -> list[Block]:
    return blocks.change_traversal_times(unit_of_work, body.to_blocks())

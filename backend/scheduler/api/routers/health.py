from fastapi import APIRouter

from scheduler.api.schemas.errors import SERVER_ERROR_RESPONSES
from scheduler.api.schemas.health import Health

router = APIRouter(responses=SERVER_ERROR_RESPONSES)


@router.get("/health")
def read_health() -> Health:
    return Health(status="ok")

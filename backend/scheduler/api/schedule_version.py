from typing import Any

from fastapi import Response

from scheduler.app.ports import UnitOfWork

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


def send_schedule_version(response: Response, unit_of_work: UnitOfWork) -> None:
    response.headers[SCHEDULE_VERSION_HEADER] = unit_of_work.schedule_version()

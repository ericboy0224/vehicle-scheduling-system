from collections.abc import AsyncIterable
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.concurrency import run_in_threadpool
from fastapi.sse import EventSourceResponse, ServerSentEvent

from scheduler.api import deps
from scheduler.app.ports import ScheduleEvents

router = APIRouter(tags=["events"])


@router.get("/events", response_class=EventSourceResponse, include_in_schema=False)
async def stream_schedule_events(
    events: Annotated[ScheduleEvents, Depends(deps.schedule_events)],
) -> AsyncIterable[ServerSentEvent]:
    version: str | None = await run_in_threadpool(events.version)
    while version is not None:
        yield ServerSentEvent(event="schedule_changed", raw_data=version)
        version = await events.wait_for_change(version)

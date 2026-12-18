from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy.orm import Session

from scheduler.api import deps
from scheduler.api.errors import register_error_handlers
from scheduler.api.routers import (
    blocks,
    conflicts,
    events,
    generation,
    health,
    services,
    timeline,
)
from scheduler.infra.db.session import session_factory
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork, read_schedule_version


def create_app(make_session: Callable[[], Session] = session_factory) -> FastAPI:
    def stored_schedule_version() -> str:
        with make_session() as session:
            return read_schedule_version(session)

    schedule_events = InProcessScheduleEvents(stored_schedule_version)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        schedule_events.close()

    app = FastAPI(
        title="Scheduler",
        generate_unique_id_function=lambda route: route.name,
        lifespan=lifespan,
    )
    app.include_router(health.router)
    app.include_router(blocks.router)
    app.include_router(services.router)
    app.include_router(conflicts.router)
    app.include_router(timeline.router)
    app.include_router(generation.router)
    app.include_router(events.router)
    register_error_handlers(app)

    def sql_unit_of_work() -> Iterator[SqlUnitOfWork]:
        with make_session() as session:
            yield SqlUnitOfWork(session, schedule_events)

    app.dependency_overrides[deps.unit_of_work] = sql_unit_of_work
    app.dependency_overrides[deps.schedule_events] = lambda: schedule_events
    return app


app = create_app()

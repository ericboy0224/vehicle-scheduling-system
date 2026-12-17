from collections.abc import Callable, Iterator

from fastapi import FastAPI
from sqlalchemy.orm import Session

from scheduler.api import deps
from scheduler.api.errors import register_error_handlers
from scheduler.api.routers import blocks, events, health, services
from scheduler.infra.db.session import session_factory
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork


def create_app(make_session: Callable[[], Session] = session_factory) -> FastAPI:
    app = FastAPI(title="Scheduler", generate_unique_id_function=lambda route: route.name)
    app.include_router(health.router)
    app.include_router(blocks.router)
    app.include_router(services.router)
    app.include_router(events.router)
    register_error_handlers(app)
    schedule_events = InProcessScheduleEvents()

    def sql_unit_of_work() -> Iterator[SqlUnitOfWork]:
        with make_session() as session:
            yield SqlUnitOfWork(session, schedule_events)

    app.dependency_overrides[deps.unit_of_work] = sql_unit_of_work
    app.dependency_overrides[deps.schedule_events] = lambda: schedule_events
    return app


app = create_app()

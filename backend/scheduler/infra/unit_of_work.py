from sqlalchemy import text
from sqlalchemy.orm import Session

from scheduler.app.ports import ScheduleEvents
from scheduler.infra.repos.blocks import SqlBlockRepo
from scheduler.infra.repos.services import SqlServiceRepo

SCHEDULE_LOCK_KEY = 3


class SqlUnitOfWork:
    def __init__(self, session: Session, events: ScheduleEvents) -> None:
        self._session = session
        self._events = events
        self.blocks = SqlBlockRepo(session)
        self.services = SqlServiceRepo(session)

    def lock_schedule(self) -> None:
        self._session.execute(
            text("SELECT pg_advisory_xact_lock(:key)"), {"key": SCHEDULE_LOCK_KEY}
        )

    def commit(self) -> None:
        self._session.commit()
        self._events.publish()

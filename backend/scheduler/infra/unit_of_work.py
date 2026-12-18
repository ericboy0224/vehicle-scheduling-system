from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from scheduler.app.ports import ScheduleEvents
from scheduler.infra.db.records import ScheduleVersionRecord
from scheduler.infra.repos.blocks import SqlBlockRepo
from scheduler.infra.repos.services import SqlServiceRepo

SCHEDULE_LOCK_KEY = 3


def read_schedule_version(session: Session) -> str:
    return str(session.scalars(select(ScheduleVersionRecord.version)).one())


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

    def schedule_version(self) -> str:
        return read_schedule_version(self._session)

    def commit(self) -> None:
        version = self._session.scalars(
            update(ScheduleVersionRecord)
            .values(version=ScheduleVersionRecord.version + 1)
            .returning(ScheduleVersionRecord.version)
        ).one()
        self._session.commit()
        self._events.publish(str(version))

from sqlalchemy import text
from sqlalchemy.orm import Session

from scheduler.infra.repos.blocks import SqlBlockRepo
from scheduler.infra.repos.services import SqlServiceRepo

SCHEDULE_LOCK_KEY = 3


class SqlUnitOfWork:
    def __init__(self, session: Session) -> None:
        self._session = session
        self.blocks = SqlBlockRepo(session)
        self.services = SqlServiceRepo(session)

    def lock_schedule(self) -> None:
        self._session.execute(
            text("SELECT pg_advisory_xact_lock(:key)"), {"key": SCHEDULE_LOCK_KEY}
        )

    def commit(self) -> None:
        self._session.commit()

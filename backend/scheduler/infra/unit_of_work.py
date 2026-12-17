from sqlalchemy.orm import Session

from scheduler.infra.repos.blocks import SqlBlockRepo
from scheduler.infra.repos.services import SqlServiceRepo


class SqlUnitOfWork:
    def __init__(self, session: Session) -> None:
        self._session = session
        self.blocks = SqlBlockRepo(session)
        self.services = SqlServiceRepo(session)

    def commit(self) -> None:
        self._session.commit()

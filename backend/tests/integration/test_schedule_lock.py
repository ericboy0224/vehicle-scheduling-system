import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.orm import sessionmaker

from scheduler.app.use_cases.services import create_service, list_services
from scheduler.domain.conflicts.conflict import NewConflictError
from scheduler.domain.schedule.service import PathNode, ServiceInput
from scheduler.infra.unit_of_work import SqlUnitOfWork

SERVICE = ServiceInput(
    vehicle_id="V1",
    start_s=28800,
    path=[PathNode(node_id="Y"), PathNode(node_id="B1"), PathNode(node_id="P1A", stop_time_s=60)],
)


def _create(make_session: sessionmaker) -> None:
    with make_session() as session:
        create_service(SqlUnitOfWork(session), SERVICE)


def _wait_for_lock_waiter(engine: Engine) -> None:
    deadline = time.monotonic() + 10
    query = text("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted")
    while time.monotonic() < deadline:
        with engine.connect() as connection:
            if connection.scalar(query):
                return
        time.sleep(0.05)
    pytest.fail("The second write did not wait for the schedule lock.")


def test_second_write_waits_for_first_write_and_sees_its_result(
    make_session: sessionmaker, engine: Engine
) -> None:
    with make_session() as session, ThreadPoolExecutor(max_workers=1) as pool:
        first = SqlUnitOfWork(session)
        first.lock_schedule()
        second = pool.submit(_create, make_session)
        _wait_for_lock_waiter(engine)
        assert not second.done()

        first.services.add(SERVICE)
        first.commit()

        with pytest.raises(NewConflictError, match="overlap"):
            second.result(timeout=10)

    with make_session() as session:
        assert len(list_services(SqlUnitOfWork(session))) == 1

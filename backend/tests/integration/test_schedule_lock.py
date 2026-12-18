import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.orm import sessionmaker

from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases.blocks import change_traversal_times
from scheduler.app.use_cases.services import create_service, delete_service, update_service
from scheduler.domain.conflicts.conflict import NewConflictError
from scheduler.domain.schedule.service import PathNode, ServiceInput
from scheduler.domain.track.block import Block
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork


def _service(start_s: int, *node_ids: str) -> ServiceInput:
    return ServiceInput(
        vehicle_id="V1",
        start_s=start_s,
        path=[
            PathNode(node_id=node_id, stop_time_s=60 if node_id.startswith("P") else None)
            for node_id in node_ids
        ],
    )


OUTBOUND = _service(28800, "Y", "B1", "P1A")
INBOUND = _service(28890, "P1A", "B1", "Y")
SECOND_OUTBOUND = _service(29100, "Y", "B1", "P1A")

Write = Callable[[UnitOfWork, list[int]], object]

CASES: dict[str, tuple[list[ServiceInput], ServiceInput, Write, str]] = {
    "create": ([], OUTBOUND, lambda uow, ids: create_service(uow, OUTBOUND), "overlap"),
    "update": (
        [OUTBOUND],
        SECOND_OUTBOUND,
        lambda uow, ids: update_service(uow, ids[0], SECOND_OUTBOUND),
        "overlap",
    ),
    "delete": (
        [OUTBOUND, INBOUND],
        SECOND_OUTBOUND,
        lambda uow, ids: delete_service(uow, ids[1]),
        "continuity",
    ),
    "change_traversal_times": (
        [OUTBOUND],
        INBOUND,
        lambda uow, ids: change_traversal_times(uow, [Block(block_id="B1", traversal_time_s=31)]),
        "overlap",
    ),
}


def _wait_for_lock_waiter(engine: Engine) -> None:
    deadline = time.monotonic() + 10
    query = text("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted")
    while time.monotonic() < deadline:
        with engine.connect() as connection:
            if connection.scalar(query):
                return
        time.sleep(0.05)
    pytest.fail("The second write did not wait for the schedule lock.")


def _run(make_session: sessionmaker, write: Write, service_ids: list[int]) -> None:
    with make_session() as session:
        write(SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0")), service_ids)


@pytest.mark.parametrize("case", CASES)
def test_second_write_waits_for_first_write_and_sees_its_result(
    make_session: sessionmaker, engine: Engine, case: str
) -> None:
    existing, first_service, second_write, kind = CASES[case]
    with make_session() as session:
        setup = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        service_ids = [setup.services.add(service) for service in existing]
        setup.commit()

    with ThreadPoolExecutor(max_workers=1) as pool, make_session() as session:
        first = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        first.lock_schedule()
        second = pool.submit(_run, make_session, second_write, service_ids)
        _wait_for_lock_waiter(engine)
        assert not second.done()

        first.services.add(first_service)
        first.commit()

        with pytest.raises(NewConflictError) as error:
            second.result(timeout=10)

    assert kind in [conflict.kind for conflict in error.value.conflicts]

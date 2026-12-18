import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from scheduler.domain.schedule.service import PathNode, Service, ServiceInput
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork

OUTBOUND = ServiceInput(
    vehicle_id="V1",
    start_s=28800,
    path=[PathNode(node_id="Y"), PathNode(node_id="B1"), PathNode(node_id="P1A", stop_time_s=60)],
)
INBOUND = ServiceInput(
    vehicle_id="V2",
    start_s=30000,
    path=[PathNode(node_id="P1A", stop_time_s=0), PathNode(node_id="B1"), PathNode(node_id="Y")],
)


def _services(make_session: sessionmaker) -> list[Service]:
    with make_session() as session:
        return SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0")).services.list_all()


def _add(make_session: sessionmaker, *services: ServiceInput) -> list[int]:
    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        service_ids = [unit_of_work.services.add(service) for service in services]
        unit_of_work.commit()
    return service_ids


def test_repo_adds_services_with_database_ids_and_ordered_paths(
    make_session: sessionmaker,
) -> None:
    first, second = _add(make_session, OUTBOUND, INBOUND)

    assert second > first
    assert _services(make_session) == [
        Service(**OUTBOUND.model_dump(), service_id=first),
        Service(**INBOUND.model_dump(), service_id=second),
    ]


def test_repo_gets_one_service_or_none(make_session: sessionmaker) -> None:
    [service_id] = _add(make_session, OUTBOUND)

    with make_session() as session:
        services = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0")).services
        assert services.get(service_id) == Service(**OUTBOUND.model_dump(), service_id=service_id)
        assert services.get(service_id + 1000) is None


def test_repo_replaces_service_and_its_whole_path(make_session: sessionmaker) -> None:
    [service_id] = _add(make_session, OUTBOUND)

    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        unit_of_work.services.replace(service_id, INBOUND)
        unit_of_work.commit()

    assert _services(make_session) == [Service(**INBOUND.model_dump(), service_id=service_id)]


def test_repo_deletes_service_and_its_path_nodes(make_session: sessionmaker) -> None:
    first, second = _add(make_session, OUTBOUND, INBOUND)

    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        unit_of_work.services.delete(first)
        unit_of_work.commit()
        path_nodes = session.execute(text("SELECT DISTINCT service_id FROM path_nodes")).all()

    assert [service.service_id for service in _services(make_session)] == [second]
    assert path_nodes == [(second,)]


def test_repo_saves_nothing_without_commit(make_session: sessionmaker) -> None:
    with make_session() as session:
        SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0")).services.add(OUTBOUND)

    assert _services(make_session) == []


@pytest.mark.parametrize(
    ("statement", "constraint"),
    [
        (
            "INSERT INTO services (vehicle_id, start_s) VALUES ('X1', 0)",
            "ck_services_vehicle_id_format",
        ),
        (
            "INSERT INTO services (vehicle_id, start_s) VALUES ('V1', 86400)",
            "ck_services_start_s_range",
        ),
        (
            "INSERT INTO path_nodes (service_id, seq, node_id) VALUES (:service_id, 9, 'P1A')",
            "ck_path_nodes_stop_time_s_at_platform",
        ),
        (
            "INSERT INTO path_nodes VALUES (:service_id, 9, 'B1', 30)",
            "ck_path_nodes_stop_time_s_at_platform",
        ),
        (
            "INSERT INTO path_nodes VALUES (:service_id, 9, 'P1A', -1)",
            "ck_path_nodes_stop_time_s_range",
        ),
        (
            "INSERT INTO path_nodes VALUES (:service_id + 1000, 0, 'Y', NULL)",
            "fk_path_nodes_service_id_services",
        ),
    ],
)
def test_database_rejects_rows_that_break_a_check(
    make_session: sessionmaker, statement: str, constraint: str
) -> None:
    [service_id] = _add(make_session, OUTBOUND)

    with make_session() as session, pytest.raises(IntegrityError, match=constraint):
        session.execute(text(statement), {"service_id": service_id})

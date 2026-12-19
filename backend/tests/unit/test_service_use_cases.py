import pytest

from scheduler.app.use_cases.services import (
    create_service,
    delete_service,
    dry_run_service_change,
    get_service,
    list_services,
    update_service,
)
from scheduler.domain.conflicts.conflict import NewConflictError
from scheduler.domain.schedule.service import PathNode, ServiceInput, UnknownServiceError
from scheduler.domain.track.adjacency import PathError


def _service(start_s: int, *nodes: str, vehicle_id: str = "V1") -> ServiceInput:
    return ServiceInput(
        vehicle_id=vehicle_id,
        start_s=start_s,
        path=[
            PathNode(node_id=node, stop_time_s=60 if node.startswith("P") else None)
            for node in nodes
        ],
    )


OUTBOUND = ("Y", "B1", "P1A", "B3", "B5", "P2A")
TO_YARD = ("P1A", "B1", "Y")


def _schedule(unit_of_work) -> list[int]:
    return [
        unit_of_work.services.add(_service(28800, "Y", "B1", "P1A")),
        unit_of_work.services.add(_service(28900, "P1A", "B1", "Y")),
        unit_of_work.services.add(_service(29100, "Y", "B1", "P1A")),
    ]


def test_list_services_returns_timed_services_by_start_time(unit_of_work) -> None:
    unit_of_work.services.add(_service(29000, *OUTBOUND, vehicle_id="V2"))
    unit_of_work.services.add(_service(28800, *OUTBOUND))

    services = list_services(unit_of_work)

    assert [(s.service_id, s.start_s, s.end_s) for s in services] == [
        (102, 28800, 29010),
        (101, 29000, 29210),
    ]


def test_get_service_raises_for_unknown_service(unit_of_work) -> None:
    with pytest.raises(UnknownServiceError):
        get_service(unit_of_work, 7)


def test_dry_run_of_create_returns_times_and_new_conflicts_and_saves_nothing(
    unit_of_work,
) -> None:
    _schedule(unit_of_work)

    service, conflicts = dry_run_service_change(
        unit_of_work, None, _service(28850, "P1A", "B3", "B5", "P2A")
    )

    assert service is not None
    assert (service.service_id, service.start_s, service.end_s) == (None, 28850, 29030)
    assert {(c.kind, tuple(c.service_ids)) for c in conflicts} >= {("overlap", (101, None))}
    assert len(unit_of_work.services.list_all()) == 3
    assert unit_of_work.events == []


def test_dry_run_ignores_conflicts_that_existed_before(unit_of_work) -> None:
    unit_of_work.services.add(_service(0, *TO_YARD))
    unit_of_work.services.add(_service(10, *TO_YARD))

    _, conflicts = dry_run_service_change(
        unit_of_work, None, _service(5000, "Y", "B2", "P1B", "B2", "Y")
    )

    assert conflicts == []


def test_dry_run_of_delete_finds_continuity_conflict(unit_of_work) -> None:
    first, second, third = _schedule(unit_of_work)

    service, conflicts = dry_run_service_change(unit_of_work, second, None)

    assert service is None
    assert [(c.kind, c.service_ids, c.node_ids) for c in conflicts] == [
        ("continuity", [first, third], ["P1A", "Y"]),
        ("insufficient_charge", [third], ["Y"]),
    ]


@pytest.mark.parametrize("service", [None, _service(0, *OUTBOUND)])
def test_dry_run_rejects_unknown_replaced_service(unit_of_work, service) -> None:
    with pytest.raises(UnknownServiceError):
        dry_run_service_change(unit_of_work, 999, service)


def test_dry_run_rejects_path_that_breaks_adjacency_list(unit_of_work) -> None:
    with pytest.raises(PathError):
        dry_run_service_change(unit_of_work, None, _service(0, "Y", "P1A"))


@pytest.mark.parametrize(
    "write",
    [
        lambda uow: create_service(uow, _service(0, "Y", "P1A")),
        lambda uow: update_service(uow, 101, _service(0, "Y", "P1A")),
    ],
    ids=["create", "update"],
)
def test_write_checks_path_before_it_takes_the_schedule_lock(unit_of_work, write) -> None:
    unit_of_work.services.add(_service(0, *OUTBOUND))

    with pytest.raises(PathError):
        write(unit_of_work)

    assert unit_of_work.events == []


def test_create_service_locks_checks_and_commits(unit_of_work) -> None:
    created = create_service(unit_of_work, _service(28800, *OUTBOUND))

    assert unit_of_work.events == ["lock", "commit"]
    assert (created.service_id, created.end_s) == (101, 29010)


def test_update_service_keeps_its_id(unit_of_work) -> None:
    first, second, _ = _schedule(unit_of_work)

    updated = update_service(unit_of_work, second, _service(28950, *TO_YARD))

    assert (updated.service_id, updated.start_s) == (second, 28950)
    assert unit_of_work.events == ["lock", "commit"]


def test_delete_service_removes_it(unit_of_work) -> None:
    unit_of_work.services.add(_service(0, *OUTBOUND))

    delete_service(unit_of_work, 101)

    assert unit_of_work.events == ["lock", "commit"]
    assert unit_of_work.services.list_all() == []


@pytest.mark.parametrize(
    "write",
    [
        lambda uow, ids: create_service(uow, _service(28850, "P1A", "B3", "B5", "P2A")),
        lambda uow, ids: update_service(uow, ids[1], _service(28800, *TO_YARD)),
        lambda uow, ids: delete_service(uow, ids[1]),
    ],
    ids=["create", "update", "delete"],
)
def test_write_with_new_conflict_raises_and_saves_nothing(unit_of_work, write) -> None:
    service_ids = _schedule(unit_of_work)
    before = unit_of_work.services.list_all()

    with pytest.raises(NewConflictError):
        write(unit_of_work, service_ids)

    assert unit_of_work.services.list_all() == before
    assert unit_of_work.events == ["lock"]


def test_update_and_delete_reject_unknown_service(unit_of_work) -> None:
    with pytest.raises(UnknownServiceError):
        update_service(unit_of_work, 999, _service(0, *OUTBOUND))
    with pytest.raises(UnknownServiceError):
        delete_service(unit_of_work, 999)
    assert unit_of_work.commits == 0


def test_create_rejects_a_new_occupancy_conflict_with_another_vehicle(unit_of_work) -> None:
    unit_of_work.services.add(_service(28800, "Y", "B1", "P1A"))

    with pytest.raises(NewConflictError) as error:
        create_service(unit_of_work, _service(30000, "Y", "B1", "P1A", vehicle_id="V2"))

    assert [(c.kind, c.service_ids) for c in error.value.conflicts] == [
        ("occupancy", [101, None]),
        ("occupancy", [101, None]),
    ]
    assert unit_of_work.commits == 0


def test_write_with_only_a_new_yard_return_warning_saves(unit_of_work) -> None:
    service_ids = _schedule(unit_of_work)
    _, conflicts = dry_run_service_change(
        unit_of_work, None, _service(29200, "P1A", "B3", "B5", "P2A")
    )

    created = create_service(unit_of_work, _service(29200, "P1A", "B3", "B5", "P2A"))

    assert [(c.kind, c.level) for c in conflicts] == [("yard_return", "warning")]
    assert created.service_id not in service_ids
    assert unit_of_work.commits == 1


def test_error_rejects_the_write_with_only_the_errors(unit_of_work) -> None:
    _schedule(unit_of_work)

    with pytest.raises(NewConflictError) as error:
        create_service(unit_of_work, _service(29150, "P1A", "B3", "B5", "P2A"))

    assert {c.level for c in error.value.conflicts} == {"error"}
    assert "Add a service back to the yard" not in str(error.value)
    assert unit_of_work.commits == 0

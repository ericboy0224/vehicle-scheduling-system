import pytest
from pydantic import ValidationError

from scheduler.domain.schedule.service import PathNode, Service, clock, time_service

TRAVERSAL_TIMES = {f"B{number}": 30 for number in range(1, 15)}


def _path(*nodes: str | tuple[str, int]) -> list[PathNode]:
    return [
        PathNode(node_id=node)
        if isinstance(node, str)
        else PathNode(node_id=node[0], stop_time_s=node[1])
        for node in nodes
    ]


def test_time_service_computes_every_arrival_and_departure() -> None:
    service = Service(
        service_id=101,
        vehicle_id="V1",
        start_s=28800,
        path=_path("Y", "B1", ("P1A", 60), "B3", "B5", ("P2A", 0)),
    )

    timed = time_service(service, {**TRAVERSAL_TIMES, "B3": 45})

    assert [(node.node_id, node.arrival_s, node.departure_s) for node in timed.path] == [
        ("Y", 28800, 28800),
        ("B1", 28800, 28830),
        ("P1A", 28830, 28890),
        ("B3", 28890, 28935),
        ("B5", 28935, 28965),
        ("P2A", 28965, 28965),
    ]
    assert (timed.start_s, timed.end_s) == (28800, 28965)


def test_time_service_starts_at_first_platform_with_its_stop_time() -> None:
    service = Service(vehicle_id="V1", start_s=29100, path=_path(("P3A", 30), "B10"))

    timed = time_service(service, TRAVERSAL_TIMES)

    assert [(node.arrival_s, node.departure_s) for node in timed.path] == [
        (29100, 29130),
        (29130, 29160),
    ]
    assert timed.service_id is None


@pytest.mark.parametrize(
    ("node_id", "stop_time_s"),
    [
        ("P1A", None),
        ("B1", 30),
        ("Y", 0),
        ("P1A", -1),
        ("P1A", 3601),
        ("P1A", 1.5),
        ("P1A", "30"),
    ],
)
def test_path_node_rejects_wrong_stop_time(node_id: str, stop_time_s: object) -> None:
    with pytest.raises(ValidationError):
        PathNode(node_id=node_id, stop_time_s=stop_time_s)


@pytest.mark.parametrize(
    ("vehicle_id", "start_s"),
    [
        ("V", 0),
        ("v1", 0),
        ("V1a", 0),
        ("1", 0),
        ("V0", 0),
        ("V01", 0),
        ("V1234567890", 0),
        ("V1", -1),
        ("V1", 86400),
        ("V1", "0"),
    ],
)
def test_service_rejects_wrong_vehicle_or_start_time(vehicle_id: str, start_s: object) -> None:
    with pytest.raises(ValidationError):
        Service(vehicle_id=vehicle_id, start_s=start_s, path=_path("Y", "B1"))


def test_service_rejects_path_with_one_node() -> None:
    with pytest.raises(ValidationError, match="at least 2 items"):
        Service(vehicle_id="V1", start_s=0, path=_path("Y"))


@pytest.mark.parametrize(
    ("seconds", "text"), [(0, "00:00:00"), (28830, "08:00:30"), (86399, "23:59:59")]
)
def test_clock_formats_seconds_from_midnight(seconds: int, text: str) -> None:
    assert clock(seconds) == text


def test_time_service_rejects_block_without_traversal_time() -> None:
    service = Service(vehicle_id="V1", start_s=0, path=_path("Y", "B1", ("P1A", 60)))

    with pytest.raises(KeyError, match="B1"):
        time_service(service, {"B2": 30})

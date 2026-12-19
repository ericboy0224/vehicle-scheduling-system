from scheduler.domain.conflicts.conflict import detect_conflicts, errors, new_conflicts
from scheduler.domain.schedule.service import PathNode, Service

TRAVERSAL_TIMES = {f"B{number}": 30 for number in range(1, 15)}
OUTBOUND = ["Y", "B1", ("P1A", 60)]
INBOUND = [("P1A", 60), "B1", "Y"]


def _service(service_id: int | None, start_s: int, nodes: list, vehicle_id: str = "V1") -> Service:
    return Service(
        service_id=service_id,
        vehicle_id=vehicle_id,
        start_s=start_s,
        path=[
            PathNode(node_id=node)
            if isinstance(node, str)
            else PathNode(node_id=node[0], stop_time_s=node[1])
            for node in nodes
        ],
    )


def test_services_in_a_chain_have_no_conflict() -> None:
    services = [_service(1, 0, OUTBOUND), _service(2, 90, INBOUND), _service(3, 500, OUTBOUND)]

    assert errors(detect_conflicts(services, TRAVERSAL_TIMES)) == []


def test_overlap_conflict_uses_half_open_intervals() -> None:
    touching = [_service(1, 0, OUTBOUND), _service(2, 90, INBOUND)]
    overlapping = [_service(1, 0, OUTBOUND), _service(2, 89, INBOUND)]

    assert detect_conflicts(touching, TRAVERSAL_TIMES) == []
    [conflict] = detect_conflicts(overlapping, TRAVERSAL_TIMES)
    assert conflict.kind == "overlap"
    assert (conflict.service_ids, conflict.vehicle_ids) == ([1, 2], ["V1"])
    assert (conflict.start_s, conflict.end_s) == (89, 90)
    assert conflict.message == "Service 1 and service 2 of V1 overlap from 00:01:29 to 00:01:30."


def test_overlap_conflict_ignores_other_vehicles() -> None:
    other = ["Y", "B2", ("P1B", 60)]
    services = [_service(1, 0, OUTBOUND), _service(2, 30, other, vehicle_id="V2")]

    assert errors(detect_conflicts(services, TRAVERSAL_TIMES)) == []


def test_overlap_conflict_marks_unsaved_service_with_null() -> None:
    services = [_service(7, 0, OUTBOUND), _service(None, 30, INBOUND)]

    overlap = [c for c in detect_conflicts(services, TRAVERSAL_TIMES) if c.kind == "overlap"]

    assert [c.service_ids for c in overlap] == [[7, None]]
    assert "the new service" in overlap[0].message


def test_continuity_conflict_names_both_nodes_and_times() -> None:
    services = [_service(1, 0, OUTBOUND), _service(2, 200, OUTBOUND)]

    [conflict] = [c for c in detect_conflicts(services, TRAVERSAL_TIMES) if c.kind == "continuity"]

    assert conflict.kind == "continuity"
    assert (conflict.service_ids, conflict.node_ids) == ([1, 2], ["P1A", "Y"])
    assert (conflict.start_s, conflict.end_s) == (90, 200)


def test_continuity_conflict_follows_start_time_order() -> None:
    services = [_service(5, 500, INBOUND), _service(4, 0, OUTBOUND), _service(6, 1000, OUTBOUND)]

    assert errors(detect_conflicts(services, TRAVERSAL_TIMES)) == []


def test_first_service_that_starts_in_the_yard_has_no_continuity_conflict() -> None:
    assert errors(detect_conflicts([_service(1, 0, OUTBOUND)], TRAVERSAL_TIMES)) == []


def test_first_service_that_starts_outside_the_yard_is_a_continuity_conflict() -> None:
    services = [_service(1, 0, OUTBOUND), _service(2, 100, INBOUND, vehicle_id="V2")]

    [conflict] = [c for c in detect_conflicts(services, TRAVERSAL_TIMES) if c.kind == "continuity"]

    assert (conflict.service_ids, conflict.vehicle_ids) == ([2], ["V2"])
    assert (conflict.node_ids, conflict.start_s, conflict.end_s) == (["Y", "P1A"], 100, 100)
    assert conflict.message == (
        "Service 2 is the first service of V2, but it starts at P1A at 00:01:40 "
        "and not in the yard."
    )


def test_longer_traversal_time_causes_overlap() -> None:
    services = [_service(1, 0, OUTBOUND), _service(2, 90, INBOUND)]

    conflicts = detect_conflicts(services, {**TRAVERSAL_TIMES, "B1": 31})

    assert [c.kind for c in conflicts] == ["overlap"]


def test_new_conflicts_keep_only_conflicts_without_an_equal_one_before() -> None:
    before = detect_conflicts([_service(1, 0, OUTBOUND), _service(2, 89, INBOUND)], TRAVERSAL_TIMES)
    moved = detect_conflicts([_service(1, 0, OUTBOUND), _service(2, 88, INBOUND)], TRAVERSAL_TIMES)

    assert new_conflicts(before, before) == []
    assert [c.kind for c in new_conflicts(before, moved)] == ["overlap"]


def test_new_conflict_with_moved_times_says_that_it_existed_before() -> None:
    before = detect_conflicts([_service(1, 0, OUTBOUND), _service(2, 89, INBOUND)], TRAVERSAL_TIMES)
    moved = detect_conflicts([_service(1, 0, OUTBOUND), _service(2, 88, INBOUND)], TRAVERSAL_TIMES)
    other = detect_conflicts([_service(1, 0, OUTBOUND), _service(3, 88, INBOUND)], TRAVERSAL_TIMES)

    [conflict] = new_conflicts(before, moved)
    [unrelated] = new_conflicts(before, other)

    assert conflict.message == (
        f"{moved[0].message} This conflict existed before the change, "
        "from 00:01:29 to 00:01:30. Its times moved."
    )
    assert unrelated.message == other[0].message


def test_continuity_conflict_puts_the_earlier_time_in_start_s() -> None:
    services = [_service(1, 0, OUTBOUND), _service(2, 50, OUTBOUND)]

    continuity = [c for c in detect_conflicts(services, TRAVERSAL_TIMES) if c.kind == "continuity"]

    assert [(c.start_s, c.end_s) for c in continuity] == [(50, 90)]


def test_last_service_that_ends_at_a_platform_is_a_yard_return_warning() -> None:
    services = [_service(1, 0, OUTBOUND), _service(2, 90, INBOUND), _service(3, 500, OUTBOUND)]

    [warning] = detect_conflicts(services, TRAVERSAL_TIMES)

    assert (warning.kind, warning.level) == ("yard_return", "warning")
    assert (warning.service_ids, warning.vehicle_ids, warning.node_ids) == ([3], ["V1"], ["P1A"])
    assert (warning.start_s, warning.end_s, warning.block_ids) == (590, 590, [])
    assert warning.message == (
        "V1 ends the day at P1A at 00:09:50, not in the yard. Add a service back to the yard."
    )


def test_last_service_that_ends_in_the_yard_has_no_yard_return_warning() -> None:
    services = [_service(1, 0, OUTBOUND), _service(2, 90, INBOUND)]

    assert detect_conflicts(services, TRAVERSAL_TIMES) == []


def test_vehicle_without_services_has_no_yard_return_warning() -> None:
    services = [_service(1, 0, OUTBOUND, vehicle_id="V2")]

    assert [c.vehicle_ids for c in detect_conflicts(services, TRAVERSAL_TIMES)] == [["V2"]]
    assert detect_conflicts([], TRAVERSAL_TIMES) == []


def test_later_service_back_to_the_yard_removes_the_yard_return_warning() -> None:
    chain = [_service(1, 0, OUTBOUND), _service(2, 90, INBOUND), _service(3, 500, OUTBOUND)]

    assert [c.kind for c in detect_conflicts(chain, TRAVERSAL_TIMES)] == ["yard_return"]
    assert detect_conflicts([*chain, _service(4, 600, INBOUND)], TRAVERSAL_TIMES) == []


def test_every_kind_except_yard_return_is_an_error() -> None:
    overlapping = [_service(1, 0, OUTBOUND), _service(2, 89, INBOUND)]

    assert [(c.kind, c.level) for c in detect_conflicts(overlapping, TRAVERSAL_TIMES)] == [
        ("overlap", "error")
    ]

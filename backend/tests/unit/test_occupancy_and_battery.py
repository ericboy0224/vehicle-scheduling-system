from scheduler.domain.conflicts.conflict import detect_conflicts, errors
from scheduler.domain.schedule.service import PathNode, Service

TRAVERSAL_TIMES = {f"B{number}": 30 for number in range(1, 15)}
LOOP = ("B3", "B5", "P2A", "B6", "B7", "P3A", "B10", "B11", "P2B", "B12", "B13", "P1A")
VIA_P1A = ("Y", "B1", "P1A", "B1", "Y")
VIA_P1B = ("Y", "B2", "P1B", "B2", "Y")


def _service(
    service_id: int | None, start_s: int, *nodes: str | tuple[str, int], vehicle_id: str = "V1"
) -> Service:
    path = [
        PathNode(node_id=node[0], stop_time_s=node[1])
        if isinstance(node, tuple)
        else PathNode(node_id=node, stop_time_s=0 if node.startswith("P") else None)
        for node in nodes
    ]
    return Service(service_id=service_id, vehicle_id=vehicle_id, start_s=start_s, path=path)


def _conflicts(*services: Service, kind: str) -> list[tuple]:
    return [
        (c.service_ids, c.vehicle_ids, c.node_ids, c.start_s, c.end_s)
        for c in detect_conflicts(list(services), TRAVERSAL_TIMES)
        if c.kind == kind
    ]


def test_two_vehicles_that_touch_on_a_block_have_no_conflict() -> None:
    first = _service(1, 0, *VIA_P1A)
    touching = _service(2, 60, *VIA_P1A, vehicle_id="V2")

    assert detect_conflicts([first, touching], TRAVERSAL_TIMES) == []


def test_two_vehicles_that_share_a_block_for_one_second_are_an_occupancy_conflict() -> None:
    first = _service(1, 0, *VIA_P1A)
    overlapping = _service(2, 59, *VIA_P1A, vehicle_id="V2")

    [conflict] = detect_conflicts([first, overlapping], TRAVERSAL_TIMES)

    assert conflict.kind == "occupancy"
    assert (conflict.service_ids, conflict.vehicle_ids, conflict.node_ids) == (
        [1, 2],
        ["V1", "V2"],
        ["B1"],
    )
    assert (conflict.start_s, conflict.end_s) == (59, 60)
    assert conflict.message == (
        "V1 (#1) and V2 (#2) are in B1 at the same time, 00:00:59 – 00:01:00."
    )


def test_two_vehicles_in_one_interlock_group_are_an_occupancy_conflict() -> None:
    first = _service(1, 0, *VIA_P1A)
    other_block = _service(None, 50, *VIA_P1B, vehicle_id="V2")

    [conflict] = detect_conflicts([first, other_block], TRAVERSAL_TIMES)

    assert (conflict.kind, conflict.node_ids, conflict.start_s, conflict.end_s) == (
        "occupancy",
        ["B1", "B2"],
        50,
        60,
    )
    assert conflict.service_ids == [1, None]
    assert conflict.message == (
        "V1 (#1) and V2 (new service) are in interlock group B1 / B2 at the same time, "
        "00:00:50 – 00:01:00."
    )


def test_two_vehicles_at_one_platform_are_an_occupancy_conflict() -> None:
    first = _service(1, 0, "Y", "B1", ("P1A", 100), "B1", "Y")
    second = _service(2, 40, "Y", "B1", ("P1A", 10), "B1", "Y", vehicle_id="V2")

    assert _conflicts(first, second, kind="occupancy") == [([1, 2], ["V1", "V2"], ["P1A"], 70, 80)]
    assert len(detect_conflicts([first, second], TRAVERSAL_TIMES)) == 1


def test_idle_hold_that_ends_when_the_next_vehicle_arrives_has_no_conflict() -> None:
    waits = _service(1, 0, "Y", "B1", "P1A")
    leaves = _service(2, 100, "P1A", "B3", "B5", "P2A")
    arrives = _service(3, 70, "Y", "B1", ("P1A", 60), "B1", "Y", vehicle_id="V2")

    assert errors(detect_conflicts([waits, leaves, arrives], TRAVERSAL_TIMES)) == []


def test_idle_hold_that_ends_one_second_late_is_an_occupancy_conflict() -> None:
    waits = _service(1, 0, "Y", "B1", "P1A")
    leaves = _service(2, 100, "P1A", "B3", "B5", "P2A")
    arrives = _service(3, 69, "Y", "B1", ("P1A", 60), "B1", "Y", vehicle_id="V2")

    conflicts = errors(detect_conflicts([waits, leaves, arrives], TRAVERSAL_TIMES))

    assert [(c.service_ids, c.node_ids, c.start_s, c.end_s) for c in conflicts] == [
        ([1, 3], ["P1A"], 99, 100),
        ([3, 2], ["P1A"], 100, 100),
    ]
    assert conflicts[0].message == (
        "V1 (waits after #1) and V2 (#3) are at P1A at the same time, 00:01:39 – 00:01:40."
    )


def test_idle_hold_after_the_last_service_lasts_to_the_end_of_the_day() -> None:
    waits = _service(1, 0, "Y", "B1", "P1A")
    arrives = _service(2, 80000, "Y", "B1", ("P1A", 60), "B1", "Y", vehicle_id="V2")

    assert _conflicts(waits, arrives, kind="occupancy") == [
        ([1, 2], ["V1", "V2"], ["P1A"], 80030, 80090)
    ]


def test_long_idle_hold_finds_a_late_vehicle_after_many_other_intervals() -> None:
    waits = _service(1, 0, "Y", "B1", "P1A")
    others = [
        _service(10 + number, 100 + number * 100, *VIA_P1B, vehicle_id=f"V{number + 2}")
        for number in range(12)
    ]
    late = _service(2, 2000, "Y", "B1", ("P1A", 60), "B1", "Y", vehicle_id="V20")

    assert _conflicts(waits, *others, late, kind="occupancy") == [
        ([1, 2], ["V1", "V20"], ["P1A"], 2030, 2090)
    ]


def test_yard_has_no_limit() -> None:
    first = _service(1, 0, *VIA_P1A)
    second = _service(2, 60, *VIA_P1B, vehicle_id="V2")

    assert detect_conflicts([first, second], TRAVERSAL_TIMES) == []


def test_battery_level_of_exactly_thirty_on_a_block_has_no_conflict() -> None:
    fifty_blocks = _service(1, 0, "Y", "B1", "P1A", *LOOP * 6, "B1", "Y")

    assert detect_conflicts([fifty_blocks], TRAVERSAL_TIMES) == []


def test_battery_level_below_thirty_is_one_low_battery_conflict_for_each_service() -> None:
    fifty_one_blocks = _service(1, 0, "Y", "B1", "P1A", *LOOP * 6, "B3", "B5", "P2A")
    later = _service(2, 2000, "P2A", "B6", "B7", "P3A")

    conflicts = errors(detect_conflicts([fifty_one_blocks, later], TRAVERSAL_TIMES))

    assert [(c.kind, c.service_ids, c.node_ids, c.start_s) for c in conflicts] == [
        ("low_battery", [1], ["B5"], 1500),
        ("low_battery", [2], ["B6"], 2000),
    ]
    assert conflicts[0].message == "V1 (#1) enters B5 with battery level 29 at 00:25:00."


def test_departure_with_battery_level_of_exactly_eighty_has_no_conflict() -> None:
    out = _service(1, 0, "Y", "B1", "P1A")
    back = _service(2, 30, "P1A", "B1", "Y")
    charged = _service(3, 84, "Y", "B1", "P1A")

    assert errors(detect_conflicts([out, back, charged], TRAVERSAL_TIMES)) == []


def test_departure_below_eighty_is_an_insufficient_charge_conflict() -> None:
    out = _service(1, 0, "Y", "B1", "P1A")
    back = _service(2, 30, "P1A", "B1", "Y")
    early = _service(None, 83, "Y", "B1", "P1A")

    [conflict] = errors(detect_conflicts([out, back, early], TRAVERSAL_TIMES))

    assert (conflict.kind, conflict.service_ids, conflict.node_ids) == (
        "insufficient_charge",
        [None],
        ["Y"],
    )
    assert (conflict.start_s, conflict.end_s) == (83, 83)
    assert conflict.message == (
        "V1 (new service) leaves the yard with battery level 79 at 00:01:23. It needs 80."
    )


def test_overlapping_services_give_no_insufficient_charge_conflict_at_the_yard_end() -> None:
    first = _service(1, 0, *VIA_P1A)
    second = _service(2, 40, *VIA_P1B)

    assert _conflicts(first, second, kind="insufficient_charge") == [([2], ["V1"], ["Y"], 40, 40)]

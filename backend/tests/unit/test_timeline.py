from scheduler.domain.schedule.service import PathNode, Service, time_service
from scheduler.domain.timeline.timeline import BatteryLevel, compute_timeline

TRAVERSAL_TIMES = {f"B{number}": 30 for number in range(1, 15)}


def _timed(service_id: int, start_s: int, *nodes: str | tuple[str, int], vehicle_id: str = "V1"):
    path = [
        PathNode(node_id=node)
        if isinstance(node, str)
        else PathNode(node_id=node[0], stop_time_s=node[1])
        for node in nodes
    ]
    service = Service(service_id=service_id, vehicle_id=vehicle_id, start_s=start_s, path=path)
    return time_service(service, TRAVERSAL_TIMES)


def test_timeline_covers_the_day_with_idle_holds_between_services() -> None:
    services = [
        _timed(1, 100, "Y", "B1", ("P1A", 60)),
        _timed(2, 400, ("P1A", 10), "B3", "B5", ("P2A", 0)),
    ]

    [timeline] = compute_timeline(services)

    assert timeline.vehicle_id == "V1"
    assert [
        (i.node_id, i.start_s, i.end_s, i.service_id, i.idle, i.battery_level)
        for i in timeline.occupancy_intervals
    ] == [
        ("Y", 0, 100, None, True, 80),
        ("Y", 100, 100, 1, False, 80),
        ("B1", 100, 130, 1, False, 79),
        ("P1A", 130, 190, 1, False, 79),
        ("P1A", 190, 400, 1, True, 79),
        ("P1A", 400, 410, 2, False, 79),
        ("B3", 410, 440, 2, False, 78),
        ("B5", 440, 470, 2, False, 77),
        ("P2A", 470, 470, 2, False, 77),
        ("P2A", 470, 86400, 2, True, 77),
    ]
    assert timeline.battery_levels == [
        BatteryLevel(time_s=0, level=80),
        BatteryLevel(time_s=100, level=79),
        BatteryLevel(time_s=410, level=78),
        BatteryLevel(time_s=440, level=77),
    ]


def test_timeline_charges_one_unit_for_each_full_charge_rate_in_the_yard() -> None:
    services = [
        _timed(1, 0, "Y", "B1", ("P1A", 0), "B1", "Y"),
        _timed(2, 85, "Y", "B1", ("P1A", 0)),
    ]

    [timeline] = compute_timeline(services)

    assert timeline.battery_levels[-3:] == [
        BatteryLevel(time_s=72, level=79),
        BatteryLevel(time_s=84, level=80),
        BatteryLevel(time_s=85, level=79),
    ]


def test_charge_stops_at_one_hundred() -> None:
    services = [
        _timed(1, 0, "Y", "B1", ("P1A", 0), "B1", "Y"),
        _timed(2, 1060, "Y", "B1", ("P1A", 0)),
    ]

    [timeline] = compute_timeline(services)

    charges = [level for level in timeline.battery_levels if 60 < level.time_s < 1060]
    assert [level.level for level in charges] == list(range(79, 101))
    assert charges[-1] == BatteryLevel(time_s=324, level=100)
    assert timeline.battery_levels[-1] == BatteryLevel(time_s=1060, level=99)


def test_vehicle_charges_only_in_the_yard() -> None:
    services = [
        _timed(1, 0, "Y", "B1", ("P1A", 0)),
        _timed(2, 1000, ("P1A", 0), "B1", "Y"),
    ]

    [timeline] = compute_timeline(services)

    assert [level.level for level in timeline.battery_levels] == [80, 79, 78]


def test_timeline_has_one_entry_for_each_vehicle_in_vehicle_order() -> None:
    services = [
        _timed(2, 50, "Y", "B2", ("P1B", 0), vehicle_id="V2"),
        _timed(1, 0, "Y", "B1", ("P1A", 0)),
    ]

    assert [timeline.vehicle_id for timeline in compute_timeline(services)] == ["V1", "V2"]


def test_idle_hold_lasts_to_the_latest_end_time_after_the_end_of_the_day() -> None:
    services = [
        _timed(1, 86300, "Y", "B1", ("P1A", 0)),
        _timed(2, 86380, "Y", "B2", ("P1B", 30), "B4", "B5", ("P2A", 0), vehicle_id="V2"),
    ]

    first, second = compute_timeline(services)

    assert (first.occupancy_intervals[-1].node_id, first.occupancy_intervals[-1].end_s) == (
        "P1A",
        86500,
    )
    assert second.occupancy_intervals[-1].end_s == 86500
    assert not second.occupancy_intervals[-1].idle


def test_timeline_sorts_the_intervals_and_battery_levels_of_overlapping_services() -> None:
    services = [
        _timed(1, 100, "Y", "B1", ("P1A", 0), "B3", "B5", ("P2A", 0)),
        _timed(2, 120, "Y", "B2", ("P1B", 0)),
    ]

    [timeline] = compute_timeline(services)

    starts = [interval.start_s for interval in timeline.occupancy_intervals]
    assert starts == sorted(starts)
    assert [(i.node_id, i.service_id) for i in timeline.occupancy_intervals[2:6]] == [
        ("B1", 1),
        ("Y", 2),
        ("B2", 2),
        ("P1A", 1),
    ]
    times = [level.time_s for level in timeline.battery_levels]
    assert times == sorted(times)

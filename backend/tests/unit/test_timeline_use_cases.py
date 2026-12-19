from scheduler.app.use_cases.timeline import read_timeline
from scheduler.domain.schedule.service import PathNode, ServiceInput


def _service(start_s: int, *node_ids: str, vehicle_id: str) -> ServiceInput:
    return ServiceInput(
        vehicle_id=vehicle_id,
        start_s=start_s,
        path=[
            PathNode(node_id=node_id, stop_time_s=0 if node_id.startswith("P") else None)
            for node_id in node_ids
        ],
    )


def test_read_timeline_returns_each_vehicle_and_the_conflicts_by_start_time(unit_of_work) -> None:
    unit_of_work.services.add(_service(100, "P1A", "B1", "Y", vehicle_id="V1"))
    unit_of_work.services.add(_service(0, "Y", "B1", "P1A", "B1", "Y", vehicle_id="V2"))
    unit_of_work.services.add(_service(20, "Y", "B2", "P1B", vehicle_id="V3"))

    timelines, conflicts = read_timeline(unit_of_work)

    assert [timeline.vehicle_id for timeline in timelines] == ["V1", "V2", "V3"]
    assert [(c.kind, c.start_s) for c in conflicts] == [
        ("occupancy", 20),
        ("occupancy", 30),
        ("yard_return", 50),
        ("continuity", 100),
    ]
    assert unit_of_work.commits == 0


def test_read_timeline_is_empty_without_services(unit_of_work) -> None:
    assert read_timeline(unit_of_work) == ([], [])

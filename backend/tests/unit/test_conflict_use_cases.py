from scheduler.app.use_cases.conflicts import list_conflicts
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


def test_list_conflicts_returns_every_conflict_by_start_time(unit_of_work) -> None:
    unit_of_work.services.add(_service(100, "P1A", "B1", "Y", vehicle_id="V1"))
    unit_of_work.services.add(_service(0, "Y", "B1", "P1A", "B1", "Y", vehicle_id="V2"))
    unit_of_work.services.add(_service(20, "Y", "B2", "P1B", vehicle_id="V3"))

    conflicts = list_conflicts(unit_of_work)

    assert [(c.kind, c.start_s) for c in conflicts] == [
        ("occupancy", 20),
        ("occupancy", 30),
        ("yard_return", 50),
        ("continuity", 100),
    ]
    assert unit_of_work.commits == 0


def test_list_conflicts_is_empty_for_a_schedule_without_conflicts(unit_of_work) -> None:
    unit_of_work.services.add(_service(0, "Y", "B1", "P1A", "B1", "Y", vehicle_id="V1"))

    assert list_conflicts(unit_of_work) == []

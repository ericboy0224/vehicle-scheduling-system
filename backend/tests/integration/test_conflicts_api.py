from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from scheduler.domain.schedule.service import PathNode, ServiceInput
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork


def _service(start_s: int, *node_ids: str, vehicle_id: str) -> ServiceInput:
    return ServiceInput(
        vehicle_id=vehicle_id,
        start_s=start_s,
        path=[
            PathNode(node_id=node_id, stop_time_s=60 if node_id.startswith("P") else None)
            for node_id in node_ids
        ],
    )


def test_list_conflicts_is_empty_without_services(client: TestClient) -> None:
    response = client.get("/conflicts")

    assert (response.status_code, response.json()) == (200, [])


def test_list_conflicts_reports_conflicts_that_bypass_the_api(
    client: TestClient, make_session: sessionmaker
) -> None:
    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        first = unit_of_work.services.add(_service(28800, "Y", "B1", "P1A", vehicle_id="V1"))
        second = unit_of_work.services.add(_service(28810, "Y", "B2", "P1B", vehicle_id="V2"))
        session.commit()

    response = client.get("/conflicts")

    assert response.status_code == 200
    assert response.json() == [
        {
            "kind": "occupancy",
            "message": (
                f"V1 (#{first}) and V2 (#{second}) are in interlock group B1 / B2 "
                "at the same time, 08:00:10 – 08:00:30."
            ),
            "service_ids": [first, second],
            "vehicle_ids": ["V1", "V2"],
            "node_ids": ["B1", "B2"],
            "start_s": 28810,
            "end_s": 28830,
            "block_ids": [],
            "level": "error",
        },
        {
            "kind": "yard_return",
            "message": (
                "V1 ends the day at P1A at 08:01:30, not in the yard. "
                "Add a service back to the yard."
            ),
            "service_ids": [first],
            "vehicle_ids": ["V1"],
            "node_ids": ["P1A"],
            "start_s": 28890,
            "end_s": 28890,
            "block_ids": [],
            "level": "warning",
        },
        {
            "kind": "yard_return",
            "message": (
                "V2 ends the day at P1B at 08:01:40, not in the yard. "
                "Add a service back to the yard."
            ),
            "service_ids": [second],
            "vehicle_ids": ["V2"],
            "node_ids": ["P1B"],
            "start_s": 28900,
            "end_s": 28900,
            "block_ids": [],
            "level": "warning",
        },
    ]

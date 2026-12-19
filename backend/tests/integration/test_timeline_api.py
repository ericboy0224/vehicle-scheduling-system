from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from scheduler.domain.schedule.service import PathNode, ServiceInput
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork


def _body(start_s: int, *node_ids: str, vehicle_id: str = "V1") -> dict:
    return {
        "vehicle_id": vehicle_id,
        "start_s": start_s,
        "path": [
            {"node_id": node_id, "stop_time_s": 60 if node_id.startswith("P") else None}
            for node_id in node_ids
        ],
    }


def test_read_timeline_is_empty_without_services(client: TestClient) -> None:
    response = client.get("/timeline")

    assert response.status_code == 200
    assert response.json() == {"vehicles": [], "conflicts": []}
    assert (
        response.headers["schedule-version"] == client.get("/services").headers["schedule-version"]
    )


def test_read_timeline_lists_occupancy_intervals_with_idle_holds(client: TestClient) -> None:
    first = client.post("/services", json=_body(28800, "Y", "B1", "P1A")).json()["service_id"]
    second = client.post("/services", json=_body(29000, "P1A", "B3", "B5", "P2A")).json()[
        "service_id"
    ]

    response = client.get("/timeline")

    assert response.status_code == 200
    assert response.json() == {
        "vehicles": [
            {
                "vehicle_id": "V1",
                "occupancy_intervals": [
                    {"node_id": "Y", "start_s": 0, "end_s": 28800, "service_id": None},
                    {"node_id": "B1", "start_s": 28800, "end_s": 28830, "service_id": first},
                    {"node_id": "P1A", "start_s": 28830, "end_s": 28890, "service_id": first},
                    {"node_id": "P1A", "start_s": 28890, "end_s": 29000, "service_id": None},
                    {"node_id": "P1A", "start_s": 29000, "end_s": 29060, "service_id": second},
                    {"node_id": "B3", "start_s": 29060, "end_s": 29090, "service_id": second},
                    {"node_id": "B5", "start_s": 29090, "end_s": 29120, "service_id": second},
                    {"node_id": "P2A", "start_s": 29120, "end_s": 29180, "service_id": second},
                    {"node_id": "P2A", "start_s": 29180, "end_s": 86400, "service_id": None},
                ],
                "battery_levels": [
                    {"time_s": 0, "level": 80},
                    {"time_s": 28800, "level": 79},
                    {"time_s": 29060, "level": 78},
                    {"time_s": 29090, "level": 77},
                ],
            }
        ],
        "conflicts": [
            {
                "kind": "yard_return",
                "message": (
                    "V1 ends the day at P2A at 08:06:20, not in the yard. "
                    "Add a service back to the yard."
                ),
                "service_ids": [second],
                "vehicle_ids": ["V1"],
                "node_ids": ["P2A"],
                "start_s": 29180,
                "end_s": 29180,
                "block_ids": [],
                "level": "warning",
            }
        ],
    }
    assert (
        response.headers["schedule-version"] == client.get("/services").headers["schedule-version"]
    )


def test_read_timeline_returns_the_conflicts_of_the_schedule(
    client: TestClient, make_session: sessionmaker
) -> None:
    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        for vehicle_id, start_s, block_id, platform_id in (
            ("V1", 28800, "B1", "P1A"),
            ("V2", 28810, "B2", "P1B"),
        ):
            unit_of_work.services.add(
                ServiceInput(
                    vehicle_id=vehicle_id,
                    start_s=start_s,
                    path=[
                        PathNode(node_id="Y"),
                        PathNode(node_id=block_id),
                        PathNode(node_id=platform_id, stop_time_s=60),
                    ],
                )
            )
        session.commit()

    response = client.get("/timeline")

    assert response.status_code == 200
    assert [vehicle["vehicle_id"] for vehicle in response.json()["vehicles"]] == ["V1", "V2"]
    assert response.json()["conflicts"] == client.get("/conflicts").json()
    assert [(c["kind"], c["level"]) for c in response.json()["conflicts"]] == [
        ("occupancy", "error"),
        ("yard_return", "warning"),
        ("yard_return", "warning"),
    ]

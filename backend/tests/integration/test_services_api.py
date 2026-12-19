import pytest
from fastapi.testclient import TestClient


def _path(*nodes: str) -> list[dict[str, object]]:
    return [
        {"node_id": node, "stop_time_s": 60} if node.startswith("P") else {"node_id": node}
        for node in nodes
    ]


def _service(start_s: int, *nodes: str, vehicle_id: str = "V1") -> dict[str, object]:
    return {"vehicle_id": vehicle_id, "start_s": start_s, "path": _path(*nodes)}


OUTBOUND = _service(28800, "Y", "B1", "P1A")
INBOUND = _service(28900, "P1A", "B1", "Y")
SECOND_OUTBOUND = _service(29100, "Y", "B1", "P1A")


def _create(client: TestClient, *services: dict[str, object]) -> list[int]:
    return [client.post("/services", json=service).json()["service_id"] for service in services]


def test_create_returns_service_with_computed_times(client: TestClient) -> None:
    response = client.post("/services", json=OUTBOUND)

    assert response.status_code == 201
    body = response.json()
    assert isinstance(body["service_id"], int)
    assert body == {
        "service_id": body["service_id"],
        "vehicle_id": "V1",
        "start_s": 28800,
        "end_s": 28890,
        "path": [
            {"node_id": "Y", "stop_time_s": None, "arrival_s": 28800, "departure_s": 28800},
            {"node_id": "B1", "stop_time_s": None, "arrival_s": 28800, "departure_s": 28830},
            {"node_id": "P1A", "stop_time_s": 60, "arrival_s": 28830, "departure_s": 28890},
        ],
    }
    assert client.get("/services").json() == [body]
    assert client.get(f"/services/{body['service_id']}").json() == body


def test_list_follows_traversal_times(client: TestClient) -> None:
    _create(client, OUTBOUND)
    client.put("/blocks", json={"changes": [{"block_id": "B1", "traversal_time_s": 45}]})

    assert client.get("/services").json()[0]["end_s"] == 28905


def test_update_keeps_service_id(client: TestClient) -> None:
    [service_id] = _create(client, OUTBOUND)

    response = client.put(f"/services/{service_id}", json=_service(29000, "Y", "B2", "P1B"))

    assert response.status_code == 200
    assert (response.json()["service_id"], response.json()["start_s"]) == (service_id, 29000)
    assert [s["service_id"] for s in client.get("/services").json()] == [service_id]


def test_delete_removes_service(client: TestClient) -> None:
    [service_id] = _create(client, OUTBOUND)

    response = client.delete(f"/services/{service_id}")

    assert response.status_code == 204
    assert client.get("/services").json() == []


def test_dry_run_of_create_returns_times_and_new_conflicts_and_saves_nothing(
    client: TestClient,
) -> None:
    [first] = _create(client, OUTBOUND)

    response = client.post(
        "/services/dry-run",
        json={"replaces": None, "service": _service(28850, "P1A", "B3", "B5", "P2A")},
    )

    assert response.status_code == 200
    body = response.json()
    assert (body["service"]["service_id"], body["service"]["end_s"]) == (None, 29030)
    assert [(c["kind"], c["level"], c["service_ids"]) for c in body["conflicts"]] == [
        ("overlap", "error", [first, None]),
        ("yard_return", "warning", [None]),
    ]
    assert len(client.get("/services").json()) == 1


def test_dry_run_of_delete_returns_continuity_conflict(client: TestClient) -> None:
    first, second, third = _create(client, OUTBOUND, INBOUND, SECOND_OUTBOUND)

    response = client.post("/services/dry-run", json={"replaces": second, "service": None})

    assert response.status_code == 200
    assert response.json()["service"] is None
    conflict, charge = response.json()["conflicts"]
    assert (charge["kind"], charge["service_ids"]) == ("insufficient_charge", [third])
    assert conflict == {
        "kind": "continuity",
        "message": (
            f"Service {first} of V1 ends at P1A at 08:01:30, but the next service, "
            f"service {third}, starts at Y at 08:05:00."
        ),
        "service_ids": [first, third],
        "vehicle_ids": ["V1"],
        "node_ids": ["P1A", "Y"],
        "start_s": 28890,
        "end_s": 29100,
        "block_ids": [],
        "level": "error",
    }


@pytest.mark.parametrize(
    ("method", "make_url", "make_body"),
    [
        ("post", lambda ids: "/services", lambda ids: _service(28850, "P1A", "B3", "B5", "P2A")),
        ("put", lambda ids: f"/services/{ids[1]}", lambda ids: _service(28800, "P1A", "B1", "Y")),
        ("delete", lambda ids: f"/services/{ids[1]}", lambda ids: None),
    ],
    ids=["create", "update", "delete"],
)
def test_write_with_new_conflict_returns_409_and_saves_nothing(
    client: TestClient, method: str, make_url, make_body
) -> None:
    service_ids = _create(client, OUTBOUND, INBOUND, SECOND_OUTBOUND)
    before = client.get("/services").json()

    response = client.request(method, make_url(service_ids), json=make_body(service_ids))

    assert response.status_code == 409
    assert response.json()["code"] == "new_conflict"
    assert response.json()["field_errors"] == []
    assert client.get("/services").json() == before


def test_write_with_only_a_new_yard_return_warning_returns_201(client: TestClient) -> None:
    _create(client, OUTBOUND, INBOUND, SECOND_OUTBOUND)
    later = _service(29300, "P1A", "B3", "B5", "P2A")

    dry_run = client.post("/services/dry-run", json={"replaces": None, "service": later}).json()
    response = client.post("/services", json=later)

    assert [(c["kind"], c["level"]) for c in dry_run["conflicts"]] == [("yard_return", "warning")]
    assert response.status_code == 201
    assert len(client.get("/services").json()) == 4


def test_409_message_lists_only_the_new_errors(client: TestClient) -> None:
    _create(client, OUTBOUND)

    response = client.post("/services", json=_service(28850, "P1A", "B3", "B5", "P2A"))

    assert response.status_code == 409
    assert "overlap" in response.json()["message"]
    assert "not in the yard" not in response.json()["message"]


def test_traversal_time_change_with_new_conflict_returns_409(client: TestClient) -> None:
    _create(client, OUTBOUND, _service(28890, "P1A", "B1", "Y"))
    change = {"changes": [{"block_id": "B1", "traversal_time_s": 31}]}

    dry_run = client.post("/blocks/dry-run", json=change).json()
    response = client.put("/blocks", json=change)

    assert [(c["kind"], c["block_ids"]) for c in dry_run["conflicts"]] == [("overlap", ["B1"])]
    assert response.status_code == 409
    assert response.json()["code"] == "new_conflict"
    assert client.get("/blocks").json()[0]["traversal_time_s"] == 30


@pytest.mark.parametrize(
    ("path", "field"),
    [
        (_path("Y", "P1A"), "path.1.node_id"),
        (_path("Y", "B1", "P9"), "path.2.node_id"),
        (_path("Y", "B1"), "path.1.node_id"),
        (_path("B1", "P1A"), "path.0.node_id"),
    ],
)
def test_path_error_returns_422_with_its_field(client: TestClient, path, field: str) -> None:
    service = {"vehicle_id": "V1", "start_s": 0, "path": path}

    created = client.post("/services", json=service)
    dry_run = client.post("/services/dry-run", json={"service": service})

    assert (created.status_code, dry_run.status_code) == (422, 422)
    assert created.json()["code"] == "invalid_path"
    assert [e["field"] for e in created.json()["field_errors"]] == [field]
    assert [e["field"] for e in dry_run.json()["field_errors"]] == [f"service.{field}"]
    assert client.get("/services").json() == []


@pytest.mark.parametrize(
    ("service", "field"),
    [
        ({**OUTBOUND, "vehicle_id": "X1"}, "vehicle_id"),
        ({**OUTBOUND, "vehicle_id": "V0"}, "vehicle_id"),
        ({**OUTBOUND, "vehicle_id": "V1234567890"}, "vehicle_id"),
        ({**OUTBOUND, "start_s": 86400}, "start_s"),
        ({**OUTBOUND, "path": [{"node_id": "Y"}, {"node_id": "B1"}, {"node_id": "P1A"}]}, "path.2"),
        (
            {**OUTBOUND, "path": [{"node_id": "Y", "stop_time_s": 5}, {"node_id": "B1"}]},
            "path.0",
        ),
        ({**OUTBOUND, "path": [{"node_id": "P1A", "stop_time_s": -1}]}, "path.0.stop_time_s"),
        (
            {**OUTBOUND, "path": _path("Y", "B1") + [{"node_id": "P1A", "stop_time_s": 3601}]},
            "path.2.stop_time_s",
        ),
        ({**OUTBOUND, "path": _path("Y")}, "path"),
    ],
)
def test_format_error_returns_422_with_its_field(client: TestClient, service, field: str) -> None:
    created = client.post("/services", json=service)
    dry_run = client.post("/services/dry-run", json={"service": service})

    assert (created.status_code, dry_run.status_code) == (422, 422)
    assert (created.json()["code"], dry_run.json()["code"]) == (
        "validation_error",
        "validation_error",
    )
    assert field in [e["field"] for e in created.json()["field_errors"]]
    assert f"service.{field}" in [e["field"] for e in dry_run.json()["field_errors"]]
    assert client.get("/services").json() == []


def test_stop_time_of_3600_seconds_is_valid(client: TestClient) -> None:
    service = {**OUTBOUND, "path": _path("Y", "B1") + [{"node_id": "P1A", "stop_time_s": 3600}]}

    assert client.post("/services", json=service).status_code == 201


def test_dry_run_without_change_returns_422(client: TestClient) -> None:
    response = client.post("/services/dry-run", json={"replaces": None, "service": None})

    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


@pytest.mark.parametrize("service_id", [999999, 2147483648])
@pytest.mark.parametrize(
    ("method", "make_url", "make_body", "field"),
    [
        ("get", lambda id: f"/services/{id}", lambda id: None, "service_id"),
        ("put", lambda id: f"/services/{id}", lambda id: OUTBOUND, "service_id"),
        ("delete", lambda id: f"/services/{id}", lambda id: None, "service_id"),
        ("post", lambda id: "/services/dry-run", lambda id: {"replaces": id}, "replaces"),
    ],
)
def test_unknown_service_returns_404(
    client: TestClient, service_id: int, method: str, make_url, make_body, field: str
) -> None:
    response = client.request(method, make_url(service_id), json=make_body(service_id))

    message = f"Service {service_id} does not exist."
    assert response.status_code == 404
    assert response.json() == {
        "code": "unknown_service",
        "message": message,
        "field_errors": [{"field": field, "message": message}],
    }

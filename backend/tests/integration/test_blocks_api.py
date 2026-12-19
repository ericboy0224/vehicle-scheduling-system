import pytest
from fastapi.testclient import TestClient

ALL_BLOCKS = [{"block_id": f"B{number}", "traversal_time_s": 30} for number in range(1, 15)]


def _changes(*pairs: tuple[str, object]) -> dict[str, list[dict[str, object]]]:
    return {
        "changes": [{"block_id": block_id, "traversal_time_s": value} for block_id, value in pairs]
    }


def test_list_blocks_returns_blocks_in_track_map_order(client: TestClient) -> None:
    response = client.get("/blocks")

    assert response.status_code == 200
    assert response.json() == ALL_BLOCKS


def test_dry_run_returns_all_changes_and_saves_nothing(client: TestClient) -> None:
    body = _changes(("B3", 45), ("B14", 3600), ("B1", 1))

    response = client.post("/blocks/dry-run", json=body)

    assert response.status_code == 200
    assert response.json() == {**body, "conflicts": [], "services": []}
    assert client.get("/blocks").json() == ALL_BLOCKS


def test_dry_run_leaves_out_saved_values_and_lists_retimed_services(client: TestClient) -> None:
    service = {
        "vehicle_id": "V1",
        "start_s": 0,
        "path": [
            {"node_id": "Y"},
            {"node_id": "B1"},
            {"node_id": "P1A", "stop_time_s": 60},
            {"node_id": "B1"},
            {"node_id": "Y"},
        ],
    }
    created = client.post("/services", json=service).json()

    response = client.post("/blocks/dry-run", json=_changes(("B1", 45), ("B2", 30)))

    after = client.put("/blocks", json=_changes(("B1", 45))).json()
    assert after[0]["traversal_time_s"] == 45
    assert response.json() == {
        "changes": [{"block_id": "B1", "traversal_time_s": 45}],
        "conflicts": [],
        "services": [{"before": created, "after": client.get("/services").json()[0]}],
    }
    assert response.json()["services"][0]["after"]["end_s"] == 150


def test_change_saves_all_changes(client: TestClient) -> None:
    response = client.put("/blocks", json=_changes(("B14", 3600), ("B3", 45)))

    expected = [
        {**block, "traversal_time_s": {"B3": 45, "B14": 3600}.get(block["block_id"], 30)}
        for block in ALL_BLOCKS
    ]
    assert response.status_code == 200
    assert response.json() == expected
    assert client.get("/blocks").json() == expected


@pytest.mark.parametrize("method", ["post", "put"])
@pytest.mark.parametrize(
    ("body", "status", "code", "field"),
    [
        (_changes(("B1", 45), ("B15", 30)), 404, "unknown_block", "changes.1.block_id"),
        (
            _changes(("B1", 45), ("B2", 50), ("B1", 60)),
            422,
            "validation_error",
            "changes.2.block_id",
        ),
        (
            _changes(("B1", 45), ("B2", 50), ("B3", 0)),
            422,
            "validation_error",
            "changes.2.traversal_time_s",
        ),
        ({"changes": []}, 422, "validation_error", "changes"),
    ],
)
def test_invalid_change_returns_error_and_saves_nothing(
    client: TestClient, method: str, body: dict, status: int, code: str, field: str
) -> None:
    response = client.request(
        method, "/blocks" if method == "put" else "/blocks/dry-run", json=body
    )

    assert response.status_code == status
    assert response.json()["code"] == code
    assert [error["field"] for error in response.json()["field_errors"]] == [field]
    assert client.get("/blocks").json() == ALL_BLOCKS


def test_unknown_block_returns_error_response(client: TestClient) -> None:
    response = client.put("/blocks", json=_changes(("B15", 30)))

    assert response.json() == {
        "code": "unknown_block",
        "message": "Block B15 does not exist.",
        "field_errors": [{"field": "changes.0.block_id", "message": "Block B15 does not exist."}],
    }


@pytest.mark.parametrize("value", [0, 3601, 30.5, "30", None])
def test_traversal_time_out_of_range_returns_field_error(client: TestClient, value: object) -> None:
    response = client.put("/blocks", json=_changes(("B1", 45), ("B2", value)))

    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "validation_error"
    assert [error["field"] for error in body["field_errors"]] == ["changes.1.traversal_time_s"]


def test_missing_body_returns_error_response(client: TestClient) -> None:
    response = client.post("/blocks/dry-run")

    assert response.status_code == 422
    assert response.json()["field_errors"][0]["field"] == "body"


def test_one_block_endpoints_do_not_exist(client: TestClient) -> None:
    assert client.put("/blocks/B1", json={"traversal_time_s": 30}).status_code in (404, 405)
    assert client.post("/blocks/B1/dry-run", json={"traversal_time_s": 30}).status_code == 404


def test_unknown_path_returns_error_response(client: TestClient) -> None:
    response = client.get("/unknown")

    assert response.status_code == 404
    assert response.json() == {"code": "http_error", "message": "Not Found", "field_errors": []}

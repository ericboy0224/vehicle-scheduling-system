from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import sessionmaker

from scheduler.app.use_cases import generation
from scheduler.app.use_cases.generation import apply_generation
from scheduler.domain.conflicts.conflict import Conflict
from scheduler.domain.generation.generation import GenerationInput
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork

EXAMPLE = {"interval_s": 300, "start_s": 28800, "end_s": 64800}
OUTBOUND = {
    "vehicle_id": "V9",
    "start_s": 3600,
    "path": [{"node_id": "Y"}, {"node_id": "B2"}, {"node_id": "P1B", "stop_time_s": 60}],
}
INBOUND = {**OUTBOUND, "start_s": 7200, "path": OUTBOUND["path"][::-1]}
COUNT_ROWS = text(
    "SELECT (SELECT count(*) FROM services), (SELECT count(*) FROM path_nodes), "
    "(SELECT sum(traversal_time_s) FROM blocks)"
)


def _rows(engine: Engine) -> tuple:
    with engine.connect() as connection:
        return tuple(connection.execute(COUNT_ROWS).one())


def _preview(client: TestClient, body: dict = EXAMPLE) -> tuple[dict, str]:
    response = client.post("/schedule-generations/dry-run", json=body)
    assert response.status_code == 200
    return response.json(), response.headers["Schedule-Version"]


def _old_schedule(client: TestClient) -> list[dict]:
    for service in (OUTBOUND, INBOUND):
        assert client.post("/services", json=service).status_code == 201
    return client.get("/services").json()


def test_minimum_interval_follows_the_traversal_times(client: TestClient) -> None:
    response = client.get("/schedule-generations/minimum-interval")

    assert response.status_code == 200
    assert response.json() == {"minimum_interval_s": 140}
    assert response.headers["Schedule-Version"]
    client.put("/blocks", json={"changes": [{"block_id": "B6", "traversal_time_s": 600}]})
    assert client.get("/schedule-generations/minimum-interval").json() == {
        "minimum_interval_s": 600
    }


def test_dry_run_returns_the_preview_and_changes_no_row(client: TestClient, engine: Engine) -> None:
    _old_schedule(client)
    before = _rows(engine)

    preview, version = _preview(client)

    assert _rows(engine) == before
    assert version
    assert (preview["interval_s"], preview["spacing_s"], preview["fleet_size"]) == (300, 300, 4)
    assert len(preview["services"]) == 160
    assert preview["removed_service_count"] == 2
    assert preview["conflicts"] == []
    assert preview["station_waits"] == [
        {"station_id": "S1", "first_departure_s": 28800, "maximum_wait_s": 300},
        {"station_id": "S2", "first_departure_s": 28920, "maximum_wait_s": 240},
        {"station_id": "S3", "first_departure_s": 29040, "maximum_wait_s": 300},
    ]


def test_minimum_interval_works_and_one_second_less_names_the_minimum(
    client: TestClient,
) -> None:
    assert (
        client.post(
            "/schedule-generations/dry-run", json={**EXAMPLE, "interval_s": 140}
        ).status_code
        == 200
    )

    response = client.post("/schedule-generations/dry-run", json={**EXAMPLE, "interval_s": 139})

    assert response.status_code == 422
    assert response.json()["field_errors"] == [
        {"field": "interval_s", "message": "Enter an interval of at least 2 min 20 s."}
    ]


@pytest.mark.parametrize(
    ("start_s", "end_s", "field"),
    [(64800, 28800, "end_s"), (28800, 28800 + 299, "end_s"), (28800, 86400, "end_s")],
)
def test_bad_window_gives_422(client: TestClient, start_s: int, end_s: int, field: str) -> None:
    body = {**EXAMPLE, "start_s": start_s, "end_s": end_s}

    for path in ("/schedule-generations/dry-run", "/schedule-generations"):
        response = client.post(path, json={**body, "schedule_version": "any"})
        assert response.status_code == 422
        assert [error["field"] for error in response.json()["field_errors"]] == [field]


def test_apply_replaces_the_schedule_and_sends_one_event(client: TestClient) -> None:
    _old_schedule(client)
    preview, version = _preview(client)

    response = client.post("/schedule-generations", json={**EXAMPLE, "schedule_version": version})

    assert response.status_code == 201
    saved = response.json()
    listed = client.get("/services")
    assert listed.json() == saved
    assert [(s["vehicle_id"], s["start_s"], s["end_s"]) for s in saved] == [
        (s["vehicle_id"], s["start_s"], s["end_s"]) for s in preview["services"]
    ]
    process, count = version.rsplit("-", 1)
    assert listed.headers["Schedule-Version"] == f"{process}-{int(count) + 1}"
    assert client.get("/conflicts").json() == []


def test_apply_after_another_write_gives_409_and_keeps_the_schedule(client: TestClient) -> None:
    _old_schedule(client)
    _, version = _preview(client)
    client.put("/blocks", json={"changes": [{"block_id": "B6", "traversal_time_s": 31}]})
    old = client.get("/services").json()

    response = client.post("/schedule-generations", json={**EXAMPLE, "schedule_version": version})

    assert response.status_code == 409
    assert response.json()["code"] == "schedule_changed"
    assert client.get("/services").json() == old


def test_apply_with_a_conflict_in_the_check_again_keeps_the_schedule(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    old = _old_schedule(client)
    _, version = _preview(client)
    conflict = Conflict(
        kind="occupancy",
        message="V1 and V2 are in B1 at the same time.",
        service_ids=[None, None],
        vehicle_ids=["V1", "V2"],
        node_ids=["B1"],
        start_s=0,
        end_s=1,
        block_ids=[],
    )
    monkeypatch.setattr(generation, "detect_conflicts", lambda services, times: [conflict])

    response = client.post("/schedule-generations", json={**EXAMPLE, "schedule_version": version})

    assert response.status_code == 409
    assert response.json()["code"] == "new_conflict"
    assert client.get("/services").json() == old


def test_apply_waits_for_the_schedule_lock_and_sees_the_other_write(
    make_session: sessionmaker, engine: Engine
) -> None:
    events = InProcessScheduleEvents()
    version = events.version()
    request = GenerationInput.model_validate(EXAMPLE)

    def apply() -> None:
        with make_session() as session:
            apply_generation(SqlUnitOfWork(session, events), events, request, version)

    with ThreadPoolExecutor(max_workers=1) as pool, make_session() as session:
        first = SqlUnitOfWork(session, events)
        first.lock_schedule()
        second = pool.submit(apply)
        with engine.connect() as connection:
            waiting = "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted"
            for _ in range(200):
                if connection.scalar(text(waiting)):
                    break
                connection.execute(text("SELECT pg_sleep(0.05)"))
        assert not second.done()
        first.commit()

        with pytest.raises(generation.ScheduleChangedError):
            second.result(timeout=30)

    assert _rows(engine)[0] == 0

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import sessionmaker

from scheduler.api import deps
from scheduler.app.use_cases import generation
from scheduler.app.use_cases.generation import apply_generation
from scheduler.domain.generation.generation import GenerationInput
from scheduler.domain.schedule.service import ServiceInput
from scheduler.infra.repos.services import SqlServiceRepo
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork, read_schedule_version
from scheduler.main import create_app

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
    assert (preview["interval_s"], preview["spacing_s"], preview["fleet_size"]) == (300, 300, 3)
    assert len(preview["services"]) == 200
    assert preview["removed_service_count"] == 2
    assert preview["conflicts"] == []
    assert preview["station_waits"] == [
        {
            "station_id": "S1",
            "first_departure_s": 28800,
            "maximum_wait_s": 300,
            "within_interval": True,
        },
        {
            "station_id": "S2",
            "first_departure_s": 28920,
            "maximum_wait_s": 240,
            "within_interval": True,
        },
        {
            "station_id": "S3",
            "first_departure_s": 29040,
            "maximum_wait_s": 300,
            "within_interval": True,
        },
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
    version = client.get("/services").headers["Schedule-Version"]
    body = {**EXAMPLE, "start_s": start_s, "end_s": end_s, "schedule_version": version}

    for path in ("/schedule-generations/dry-run", "/schedule-generations"):
        response = client.post(path, json=body)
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
    assert listed.headers["Schedule-Version"] == str(int(version) + 1)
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


def test_apply_with_a_real_overlap_in_the_check_again_keeps_the_schedule(
    client: TestClient, make_session: sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    old = _old_schedule(client)
    preview, version = _preview(client)
    overlapping = ServiceInput.model_validate(preview["services"][0])
    add = SqlServiceRepo.add
    outside: list[int] = []

    def add_after_a_write_outside_the_api(repo: SqlServiceRepo, service: ServiceInput) -> int:
        if not outside:
            with make_session() as session:
                outside.append(add(SqlServiceRepo(session), overlapping))
                session.commit()
        return add(repo, service)

    monkeypatch.setattr(SqlServiceRepo, "add", add_after_a_write_outside_the_api)

    response = client.post("/schedule-generations", json={**EXAMPLE, "schedule_version": version})

    assert response.status_code == 409
    assert response.json()["code"] == "new_conflict"
    assert "overlap" in response.json()["message"].lower()
    listed = client.get("/services").json()
    assert [service["service_id"] for service in listed] == [
        *(service["service_id"] for service in old),
        *outside,
    ]


def test_apply_waits_for_the_schedule_lock_and_sees_the_other_write(
    make_session: sessionmaker, engine: Engine
) -> None:
    events = InProcessScheduleEvents(lambda: "0")
    request = GenerationInput.model_validate(EXAMPLE)
    with make_session() as session:
        version = read_schedule_version(session)

    def apply() -> None:
        with make_session() as session:
            apply_generation(SqlUnitOfWork(session, events), request, version)

    with ThreadPoolExecutor(max_workers=1) as pool, make_session() as session:
        first = SqlUnitOfWork(session, events)
        first.lock_schedule()
        first.services.add(ServiceInput.model_validate(OUTBOUND))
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

    assert _rows(engine)[:2] == (1, 3)


def test_apply_after_a_write_that_did_not_publish_yet_gives_409(
    make_session: sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = create_app(make_session)
    client = TestClient(app)
    _old_schedule(client)
    _, version = _preview(client)
    monkeypatch.setattr(app.dependency_overrides[deps.schedule_events](), "publish", _no_publish)
    assert client.post("/services", json={**OUTBOUND, "start_s": 10800}).status_code == 201
    old = client.get("/services").json()

    response = client.post("/schedule-generations", json={**EXAMPLE, "schedule_version": version})

    assert response.status_code == 409
    assert response.json()["code"] == "schedule_changed"
    assert client.get("/services").json() == old


def _no_publish(*_: object) -> None:
    return None


def test_two_app_instances_see_one_schedule_version(make_session: sessionmaker) -> None:
    first = TestClient(create_app(make_session))
    second = TestClient(create_app(make_session))
    _old_schedule(first)
    reads = ("/services", "/conflicts", "/timeline", "/schedule-generations/minimum-interval")

    versions = {
        client.get(path).headers["Schedule-Version"] for client in (first, second) for path in reads
    }
    _, version = _preview(first)
    assert second.post("/services", json={**OUTBOUND, "start_s": 10800}).status_code == 201
    response = first.post("/schedule-generations", json={**EXAMPLE, "schedule_version": version})

    assert len(versions) == 1
    assert response.status_code == 409
    assert response.json()["code"] == "schedule_changed"

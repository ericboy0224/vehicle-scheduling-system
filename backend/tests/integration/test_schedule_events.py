import asyncio
import queue
import socket
import threading
import time
from collections.abc import Iterator

import fastapi.routing
import httpx
import pytest
import uvicorn
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

from scheduler.api import deps
from scheduler.api.routers.events import stream_schedule_events
from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases import conflicts, services
from scheduler.domain.conflicts.conflict import Conflict
from scheduler.domain.schedule.service import TimedService
from scheduler.domain.track.block import Block
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork
from scheduler.main import create_app

OUTBOUND = {
    "vehicle_id": "V1",
    "start_s": 28800,
    "path": [{"node_id": "Y"}, {"node_id": "B1"}, {"node_id": "P1A", "stop_time_s": 60}],
}
INBOUND = {
    "vehicle_id": "V1",
    "start_s": 28900,
    "path": [{"node_id": "P1A", "stop_time_s": 60}, {"node_id": "B1"}, {"node_id": "Y"}],
}


def _traversal_time(block_id: str, traversal_time_s: int) -> dict[str, object]:
    return {"changes": [{"block_id": block_id, "traversal_time_s": traversal_time_s}]}


@pytest.fixture
def app(make_session: sessionmaker) -> FastAPI:
    return create_app(make_session)


@pytest.fixture
def base_url(app: FastAPI) -> Iterator[str]:
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
    thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    deadline = time.monotonic() + 10
    while not server.started and time.monotonic() < deadline:
        time.sleep(0.01)
    yield f"http://127.0.0.1:{sock.getsockname()[1]}"
    server.should_exit = True
    thread.join(timeout=10)


class EventReader:
    def __init__(self, base_url: str) -> None:
        self.messages: queue.Queue[list[str]] = queue.Queue()
        self._client = httpx.Client(base_url=base_url, timeout=None)
        self._response = self._client.send(
            self._client.build_request("GET", "/events"), stream=True
        )
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        lines: list[str] = []
        try:
            for line in self._response.iter_lines():
                if line:
                    lines.append(line)
                else:
                    self.messages.put(lines)
                    lines = []
        except httpx.HTTPError:
            pass

    def next_version(self, timeout_s: float = 5) -> str:
        while True:
            message = self.messages.get(timeout=timeout_s)
            if not message[0].startswith(":"):
                assert message[0] == "event: schedule_changed"
                return message[1].removeprefix("data: ")

    def close(self) -> None:
        self._response.close()
        self._client.close()


@pytest.fixture
def reader(base_url: str) -> Iterator[EventReader]:
    reader = EventReader(base_url)
    yield reader
    reader.close()


def _schedule_events(app: FastAPI) -> InProcessScheduleEvents:
    return app.dependency_overrides[deps.schedule_events]()


def test_stream_headers_allow_proxy_without_buffering(base_url: str) -> None:
    with (
        httpx.Client(base_url=base_url) as client,
        client.stream("GET", "/events") as response,
    ):
        assert response.headers["content-type"].startswith("text/event-stream")
        assert response.headers["cache-control"] == "no-cache"
        assert response.headers["x-accel-buffering"] == "no"


def test_new_connection_gets_current_version(
    app: FastAPI, base_url: str, reader: EventReader
) -> None:
    first = reader.next_version()
    httpx.post(f"{base_url}/services", json=OUTBOUND).raise_for_status()
    changed = reader.next_version()

    second = EventReader(base_url)
    try:
        assert first != changed
        assert second.next_version() == changed == _schedule_events(app).version()
    finally:
        second.close()


def test_each_commit_sends_one_event_and_rejected_write_sends_none(
    base_url: str, reader: EventReader
) -> None:
    versions = [reader.next_version()]
    httpx.post(f"{base_url}/services", json=OUTBOUND).raise_for_status()
    versions.append(reader.next_version())

    assert httpx.post(f"{base_url}/services", json=OUTBOUND).status_code == 409
    httpx.put(f"{base_url}/blocks", json=_traversal_time("B1", 31)).raise_for_status()
    versions.append(reader.next_version())

    httpx.post(f"{base_url}/services", json=INBOUND).raise_for_status()
    versions.append(reader.next_version())
    assert httpx.put(f"{base_url}/blocks", json=_traversal_time("B1", 45)).status_code == 409
    with pytest.raises(queue.Empty):
        reader.next_version(timeout_s=0.5)

    counts = [int(version.split("-")[1]) for version in versions]
    assert counts == list(range(counts[0], counts[0] + 4))


def test_dry_run_and_read_send_no_event(base_url: str, reader: EventReader) -> None:
    reader.next_version()
    httpx.post(
        f"{base_url}/services/dry-run", json={"replaces": None, "service": OUTBOUND}
    ).raise_for_status()
    httpx.post(
        f"{base_url}/blocks/dry-run",
        json=_traversal_time("B1", 31),
    ).raise_for_status()
    httpx.get(f"{base_url}/services").raise_for_status()

    with pytest.raises(queue.Empty):
        reader.next_version(timeout_s=0.5)


def test_idle_stream_sends_keep_alive_comment(
    monkeypatch: pytest.MonkeyPatch, base_url: str
) -> None:
    monkeypatch.setattr(fastapi.routing, "_PING_INTERVAL", 0.1)
    reader = EventReader(base_url)
    try:
        reader.next_version()
        assert reader.messages.get(timeout=5) == [": ping"]
    finally:
        reader.close()


def test_stream_closes_when_client_disconnects(
    monkeypatch: pytest.MonkeyPatch, app: FastAPI, base_url: str
) -> None:
    monkeypatch.setattr(fastapi.routing, "_PING_INTERVAL", 0.1)
    events = _schedule_events(app)
    reader = EventReader(base_url)
    reader.next_version()
    assert events.listener_count == 1

    reader.close()

    deadline = time.monotonic() + 5
    while events.listener_count and time.monotonic() < deadline:
        time.sleep(0.05)
    assert events.listener_count == 0


def _fail() -> None:
    raise RuntimeError


def test_failed_commit_publishes_nothing(
    monkeypatch: pytest.MonkeyPatch, make_session: sessionmaker
) -> None:
    events = InProcessScheduleEvents()
    before = events.version()
    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, events)
        monkeypatch.setattr(session, "commit", _fail)
        with pytest.raises(RuntimeError):
            unit_of_work.commit()

    assert events.version() == before


def test_commit_publishes_after_data_is_visible(make_session: sessionmaker) -> None:
    events = InProcessScheduleEvents()
    seen: list[int] = []

    def publish() -> None:
        with make_session() as reader:
            seen.append(
                reader.scalar(text("SELECT traversal_time_s FROM blocks WHERE block_id = 'B1'"))
            )

    events.publish = publish
    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, events)
        unit_of_work.blocks.save_all([Block(block_id="B1", traversal_time_s=45)])
        unit_of_work.commit()

    assert seen == [45]


def test_stream_ends_when_app_shuts_down(app: FastAPI) -> None:
    events = _schedule_events(app)

    async def stream_until_shutdown() -> list[str | None]:
        async with app.router.lifespan_context(app):
            stream = aiter(stream_schedule_events(events))
            first = await anext(stream)
            waiting = asyncio.ensure_future(anext(stream))
            await asyncio.sleep(0.05)
            assert not waiting.done()
        with pytest.raises(StopAsyncIteration):
            await asyncio.wait_for(waiting, timeout=1)
        late = await events.wait_for_change(events.version())
        return [first.raw_data, late]

    assert asyncio.run(stream_until_shutdown()) == [events.version(), None]


def test_service_list_names_its_schedule_version(app: FastAPI) -> None:
    client = TestClient(app)
    before = client.get("/services").headers["schedule-version"]
    client.post("/services", json=OUTBOUND).raise_for_status()

    after = client.get("/services").headers["schedule-version"]

    assert before != after == _schedule_events(app).version()


def test_service_list_reads_the_version_before_the_services(
    monkeypatch: pytest.MonkeyPatch, app: FastAPI
) -> None:
    events = _schedule_events(app)
    before = events.version()
    list_services = services.list_services

    def commit_during_read(unit_of_work: UnitOfWork) -> list[TimedService]:
        events.publish()
        return list_services(unit_of_work)

    monkeypatch.setattr(services, "list_services", commit_during_read)

    response = TestClient(app).get("/services")

    assert response.headers["schedule-version"] == before != events.version()


def test_conflict_list_names_the_version_that_it_read_before_the_conflicts(
    monkeypatch: pytest.MonkeyPatch, app: FastAPI
) -> None:
    events = _schedule_events(app)
    client = TestClient(app)
    client.post("/services", json=OUTBOUND).raise_for_status()
    before = events.version()
    list_conflicts = conflicts.list_conflicts

    def commit_during_read(unit_of_work: UnitOfWork) -> list[Conflict]:
        events.publish()
        return list_conflicts(unit_of_work)

    monkeypatch.setattr(conflicts, "list_conflicts", commit_during_read)

    response = client.get("/conflicts")

    assert response.headers["schedule-version"] == before != events.version()

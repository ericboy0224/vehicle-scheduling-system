from collections.abc import Callable

import pytest

from scheduler.domain.schedule.service import Service, ServiceInput
from scheduler.domain.track.block import Block


class FakeBlockRepo:
    def __init__(self, on_read: Callable[[], None]) -> None:
        self._on_read = on_read
        self.blocks = {
            f"B{number}": Block(block_id=f"B{number}", traversal_time_s=30)
            for number in (14, 2, 10, 1, *range(3, 10), 11, 12, 13)
        }

    def list_all(self) -> list[Block]:
        self._on_read()
        return list(self.blocks.values())

    def save_all(self, blocks: list[Block]) -> None:
        self.blocks.update({block.block_id: block for block in blocks})


class FakeServiceRepo:
    def __init__(self, on_read: Callable[[], None]) -> None:
        self._on_read = on_read
        self.services: dict[int, Service] = {}

    def list_all(self) -> list[Service]:
        self._on_read()
        return list(self.services.values())

    def get(self, service_id: int) -> Service | None:
        self._on_read()
        return self.services.get(service_id)

    def add(self, service: ServiceInput) -> int:
        service_id = max(self.services, default=100) + 1
        self.services[service_id] = Service(**service.model_dump(), service_id=service_id)
        return service_id

    def replace(self, service_id: int, service: ServiceInput) -> None:
        self.services[service_id] = Service(**service.model_dump(), service_id=service_id)

    def delete(self, service_id: int) -> None:
        del self.services[service_id]

    def delete_all(self) -> None:
        self.services.clear()


class FakeUnitOfWork:
    def __init__(self) -> None:
        self.blocks = FakeBlockRepo(self._read)
        self.services = FakeServiceRepo(self._read)
        self.events: list[str] = []

    def _read(self) -> None:
        if "commit" in self.events:
            self.events.append("read after commit")

    def lock_schedule(self) -> None:
        self.events.append("lock")

    def schedule_version(self) -> str:
        self.events.append("read version")
        return str(self.commits)

    def commit(self) -> None:
        self.events.append("commit")

    @property
    def commits(self) -> int:
        return self.events.count("commit")


@pytest.fixture
def unit_of_work() -> FakeUnitOfWork:
    return FakeUnitOfWork()

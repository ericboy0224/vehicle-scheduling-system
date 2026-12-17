from typing import Protocol

from scheduler.domain.schedule.service import Service, ServiceInput
from scheduler.domain.track.block import Block


class BlockRepo(Protocol):
    def list_all(self) -> list[Block]: ...

    def save_all(self, blocks: list[Block]) -> None: ...


class ServiceRepo(Protocol):
    def list_all(self) -> list[Service]: ...

    def get(self, service_id: int) -> Service | None: ...

    def add(self, service: ServiceInput) -> int: ...

    def replace(self, service_id: int, service: ServiceInput) -> None: ...

    def delete(self, service_id: int) -> None: ...


class UnitOfWork(Protocol):
    blocks: BlockRepo
    services: ServiceRepo

    def lock_schedule(self) -> None: ...

    def commit(self) -> None: ...

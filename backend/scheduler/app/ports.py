from typing import Protocol

from scheduler.domain.track.block import Block


class BlockRepo(Protocol):
    def list_all(self) -> list[Block]: ...

    def save_all(self, blocks: list[Block]) -> None: ...


class UnitOfWork(Protocol):
    blocks: BlockRepo

    def commit(self) -> None: ...

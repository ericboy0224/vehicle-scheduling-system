import asyncio
import contextlib
import threading
from uuid import uuid4


class InProcessScheduleEvents:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._process_id = uuid4().hex[:8]
        self._count = 0
        self._closed = False
        self._listeners: set[tuple[asyncio.AbstractEventLoop, asyncio.Event]] = set()

    @property
    def listener_count(self) -> int:
        return len(self._listeners)

    def version(self) -> str:
        return f"{self._process_id}-{self._count}"

    def publish(self) -> None:
        with self._lock:
            self._count += 1
            listeners = list(self._listeners)
        self._wake(listeners)

    def close(self) -> None:
        with self._lock:
            self._closed = True
            listeners = list(self._listeners)
        self._wake(listeners)

    async def wait_for_change(self, version: str) -> str | None:
        listener = (asyncio.get_running_loop(), asyncio.Event())
        with self._lock:
            if self._closed or self.version() != version:
                return self._current()
            self._listeners.add(listener)
        try:
            await listener[1].wait()
        finally:
            with self._lock:
                self._listeners.discard(listener)
        return self._current()

    def _current(self) -> str | None:
        return None if self._closed else self.version()

    @staticmethod
    def _wake(listeners: list[tuple[asyncio.AbstractEventLoop, asyncio.Event]]) -> None:
        for loop, changed in listeners:
            with contextlib.suppress(RuntimeError):
                loop.call_soon_threadsafe(changed.set)

import asyncio
import contextlib
import threading
from collections.abc import Callable


class InProcessScheduleEvents:
    def __init__(self, read_version: Callable[[], str]) -> None:
        self._read_version = read_version
        self._lock = threading.Lock()
        self._latest = 0
        self._closed = False
        self._listeners: set[tuple[asyncio.AbstractEventLoop, asyncio.Event]] = set()

    @property
    def listener_count(self) -> int:
        return len(self._listeners)

    def version(self) -> str:
        stored = int(self._read_version())
        with self._lock:
            return str(max(stored, self._latest))

    def publish(self, version: str) -> None:
        with self._lock:
            if int(version) <= self._latest:
                return
            self._latest = int(version)
            listeners = list(self._listeners)
        self._wake(listeners)

    def close(self) -> None:
        with self._lock:
            self._closed = True
            listeners = list(self._listeners)
        self._wake(listeners)

    async def wait_for_change(self, version: str) -> str | None:
        while True:
            listener = (asyncio.get_running_loop(), asyncio.Event())
            with self._lock:
                if self._closed:
                    return None
                if self._latest > int(version):
                    return str(self._latest)
                self._listeners.add(listener)
            try:
                await listener[1].wait()
            finally:
                with self._lock:
                    self._listeners.discard(listener)

    @staticmethod
    def _wake(listeners: list[tuple[asyncio.AbstractEventLoop, asyncio.Event]]) -> None:
        for loop, changed in listeners:
            with contextlib.suppress(RuntimeError):
                loop.call_soon_threadsafe(changed.set)

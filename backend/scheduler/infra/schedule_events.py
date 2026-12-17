import asyncio
import contextlib
import threading
from uuid import uuid4


class InProcessScheduleEvents:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._process_id = uuid4().hex[:8]
        self._count = 0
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
        for loop, changed in listeners:
            with contextlib.suppress(RuntimeError):
                loop.call_soon_threadsafe(changed.set)

    async def wait_for_change(self, version: str) -> str:
        listener = (asyncio.get_running_loop(), asyncio.Event())
        with self._lock:
            if self.version() != version:
                return self.version()
            self._listeners.add(listener)
        try:
            await listener[1].wait()
        finally:
            with self._lock:
                self._listeners.discard(listener)
        return self.version()

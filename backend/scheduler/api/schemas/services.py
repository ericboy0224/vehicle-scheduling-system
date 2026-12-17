from typing import Self

from pydantic import BaseModel, model_validator

from scheduler.domain.conflicts.conflict import Conflict
from scheduler.domain.schedule.service import ServiceInput, TimedService


class Service(TimedService):
    service_id: int


class ServiceChange(BaseModel):
    replaces: int | None = None
    service: ServiceInput | None = None

    @model_validator(mode="after")
    def _changes_something(self) -> Self:
        if self.replaces is None and self.service is None:
            raise ValueError("A service change needs replaces, service, or both.")
        return self


class ServiceImpact(BaseModel):
    service: TimedService | None
    conflicts: list[Conflict]

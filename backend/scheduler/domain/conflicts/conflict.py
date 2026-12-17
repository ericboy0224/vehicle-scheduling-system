from collections.abc import Mapping
from typing import Literal

from pydantic import BaseModel

ConflictKind = Literal["overlap", "continuity", "occupancy", "low_battery", "insufficient_charge"]


class Conflict(BaseModel):
    kind: ConflictKind
    message: str
    service_ids: list[int]
    block_ids: list[str]


def detect_conflicts(traversal_times: Mapping[str, int]) -> list[Conflict]:
    return []

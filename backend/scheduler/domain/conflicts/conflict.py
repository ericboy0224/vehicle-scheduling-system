from collections.abc import Mapping, Sequence
from typing import Literal

from pydantic import BaseModel

from scheduler.domain.schedule.service import (
    Service,
    TimedService,
    clock,
    continues,
    runs_by_vehicle,
    time_service,
)
from scheduler.domain.track.track_map import YARD

ConflictKind = Literal["overlap", "continuity", "occupancy", "low_battery", "insufficient_charge"]


class Conflict(BaseModel):
    kind: ConflictKind
    message: str
    service_ids: list[int | None]
    vehicle_ids: list[str]
    node_ids: list[str]
    start_s: int
    end_s: int
    block_ids: list[str]


class NewConflictError(Exception):
    def __init__(self, conflicts: list[Conflict]) -> None:
        super().__init__(
            " ".join(["The change adds a new conflict."] + [c.message for c in conflicts])
        )
        self.conflicts = conflicts


def _name(service: TimedService) -> str:
    if service.service_id is None:
        return "the new service"
    return f"service {service.service_id}"


def _overlap(first: TimedService, second: TimedService) -> Conflict | None:
    start_s = max(first.start_s, second.start_s)
    end_s = min(first.end_s, second.end_s)
    if start_s >= end_s:
        return None
    return Conflict(
        kind="overlap",
        message=(
            f"{_name(first).capitalize()} and {_name(second)} of {first.vehicle_id} overlap "
            f"from {clock(start_s)} to {clock(end_s)}."
        ),
        service_ids=[first.service_id, second.service_id],
        vehicle_ids=[first.vehicle_id],
        node_ids=[],
        start_s=start_s,
        end_s=end_s,
        block_ids=[],
    )


def _continuity(previous: TimedService, following: TimedService) -> Conflict | None:
    if continues(previous, following):
        return None
    return Conflict(
        kind="continuity",
        message=(
            f"{_name(previous).capitalize()} of {previous.vehicle_id} ends at "
            f"{previous.last_node_id} at {clock(previous.end_s)}, but the next service, "
            f"{_name(following)}, starts at {following.first_node_id} "
            f"at {clock(following.start_s)}."
        ),
        service_ids=[previous.service_id, following.service_id],
        vehicle_ids=[previous.vehicle_id],
        node_ids=[previous.last_node_id, following.first_node_id],
        start_s=min(previous.end_s, following.start_s),
        end_s=max(previous.end_s, following.start_s),
        block_ids=[],
    )


def _first_service(first: TimedService) -> Conflict | None:
    if first.first_node_id == YARD:
        return None
    return Conflict(
        kind="continuity",
        message=(
            f"{_name(first).capitalize()} is the first service of {first.vehicle_id}, but it "
            f"starts at {first.first_node_id} at {clock(first.start_s)} and not in the yard."
        ),
        service_ids=[first.service_id],
        vehicle_ids=[first.vehicle_id],
        node_ids=[YARD, first.first_node_id],
        start_s=first.start_s,
        end_s=first.start_s,
        block_ids=[],
    )


def detect_overlap_conflicts(services: Sequence[TimedService]) -> list[Conflict]:
    return [
        conflict
        for run in runs_by_vehicle(services)
        for index, first in enumerate(run)
        for second in run[index + 1 :]
        if (conflict := _overlap(first, second))
    ]


def detect_continuity_conflicts(services: Sequence[TimedService]) -> list[Conflict]:
    runs = runs_by_vehicle(services)
    return [conflict for run in runs if (conflict := _first_service(run[0]))] + [
        conflict
        for run in runs
        for previous, following in zip(run, run[1:], strict=False)
        if (conflict := _continuity(previous, following))
    ]


def detect_conflicts(
    services: Sequence[Service], traversal_times: Mapping[str, int]
) -> list[Conflict]:
    timed = [time_service(service, traversal_times) for service in services]
    return detect_overlap_conflicts(timed) + detect_continuity_conflicts(timed)


def new_conflicts(before: Sequence[Conflict], after: Sequence[Conflict]) -> list[Conflict]:
    return [conflict for conflict in after if conflict not in before]

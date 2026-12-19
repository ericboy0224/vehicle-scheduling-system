from collections.abc import Mapping, Sequence
from typing import Literal

from pydantic import BaseModel, ConfigDict

from scheduler.domain.schedule.service import (
    Service,
    TimedService,
    clock,
    continues,
    runs_by_vehicle,
    time_service,
)
from scheduler.domain.timeline.timeline import (
    DEPARTURE_MINIMUM,
    LOW_BATTERY_THRESHOLD,
    OccupancyInterval,
    VehicleTimeline,
    compute_timeline,
)
from scheduler.domain.track.track_map import BLOCKS, INTERLOCK_GROUPS, YARD

ConflictKind = Literal[
    "overlap", "continuity", "occupancy", "low_battery", "insufficient_charge", "yard_return"
]
ConflictLevel = Literal["error", "warning"]


class Conflict(BaseModel):
    kind: ConflictKind
    message: str
    service_ids: list[int | None]
    vehicle_ids: list[str]
    node_ids: list[str]
    start_s: int
    end_s: int
    block_ids: list[str]
    level: ConflictLevel = "error"

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


def errors(conflicts: Sequence[Conflict]) -> list[Conflict]:
    return [conflict for conflict in conflicts if conflict.level == "error"]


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


def _reference(service_id: int | None) -> str:
    return "new service" if service_id is None else f"#{service_id}"


def _party(vehicle_id: str, interval: OccupancyInterval) -> str:
    if interval.idle:
        return f"{vehicle_id} (waits after {_reference(interval.service_id)})"
    return f"{vehicle_id} ({_reference(interval.service_id)})"


def _place(node_id: str) -> str | int:
    for index, group in enumerate(INTERLOCK_GROUPS):
        if node_id in group:
            return index
    return node_id


def _held_places(
    timelines: Sequence[VehicleTimeline],
) -> list[tuple[str, OccupancyInterval]]:
    held = [
        (timeline.vehicle_id, interval)
        for timeline in timelines
        for interval in timeline.occupancy_intervals
        if interval.node_id != YARD
    ]
    return sorted(held, key=lambda item: (item[1].start_s, item[1].end_s, item[0]))


def _occupancy(
    first: tuple[str, OccupancyInterval], second: tuple[str, OccupancyInterval]
) -> Conflict | None:
    (first_vehicle, a), (second_vehicle, b) = first, second
    if first_vehicle == second_vehicle or _place(a.node_id) != _place(b.node_id):
        return None
    if not (a.start_s < b.end_s and b.start_s < a.end_s):
        return None
    start_s, end_s = max(a.start_s, b.start_s), min(a.end_s, b.end_s)
    node_ids = sorted({a.node_id, b.node_id}, key=lambda node_id: (len(node_id), node_id))
    if len(node_ids) == 1:
        where = f"{'in' if node_ids[0] in BLOCKS else 'at'} {node_ids[0]}"
    else:
        where = f"in interlock group {' / '.join(node_ids)}"
    return Conflict(
        kind="occupancy",
        message=(
            f"{_party(first_vehicle, a)} and {_party(second_vehicle, b)} are {where} "
            f"at the same time, {clock(start_s)} – {clock(end_s)}."
        ),
        service_ids=[a.service_id, b.service_id],
        vehicle_ids=[first_vehicle, second_vehicle],
        node_ids=node_ids,
        start_s=start_s,
        end_s=end_s,
        block_ids=[],
    )


def detect_occupancy_conflicts(timelines: Sequence[VehicleTimeline]) -> list[Conflict]:
    held = _held_places(timelines)
    conflicts: list[Conflict] = []
    for index, first in enumerate(held):
        for second in held[index + 1 :]:
            if second[1].start_s >= first[1].end_s:
                break
            if conflict := _occupancy(first, second):
                conflicts.append(conflict)
    return conflicts


def _battery_conflict(
    kind: ConflictKind, message: str, vehicle_id: str, interval: OccupancyInterval
) -> Conflict:
    return Conflict(
        kind=kind,
        message=message,
        service_ids=[interval.service_id],
        vehicle_ids=[vehicle_id],
        node_ids=[interval.node_id],
        start_s=interval.start_s,
        end_s=interval.start_s,
        block_ids=[],
    )


def detect_low_battery_conflicts(timelines: Sequence[VehicleTimeline]) -> list[Conflict]:
    conflicts: list[Conflict] = []
    for timeline in timelines:
        reported: set[int | None] = set()
        for interval in timeline.occupancy_intervals:
            if (
                interval.node_id in BLOCKS
                and interval.battery_level < LOW_BATTERY_THRESHOLD
                and interval.service_id not in reported
            ):
                reported.add(interval.service_id)
                conflicts.append(
                    _battery_conflict(
                        "low_battery",
                        f"{timeline.vehicle_id} ({_reference(interval.service_id)}) enters "
                        f"{interval.node_id} with battery level {interval.battery_level} "
                        f"at {clock(interval.start_s)}.",
                        timeline.vehicle_id,
                        interval,
                    )
                )
    return conflicts


def _service_starts(timeline: VehicleTimeline) -> list[OccupancyInterval]:
    starts: dict[int | None, OccupancyInterval] = {}
    for interval in timeline.occupancy_intervals:
        if not interval.idle:
            starts.setdefault(interval.service_id, interval)
    return list(starts.values())


def detect_insufficient_charge_conflicts(
    timelines: Sequence[VehicleTimeline],
) -> list[Conflict]:
    return [
        _battery_conflict(
            "insufficient_charge",
            f"{timeline.vehicle_id} ({_reference(start.service_id)}) leaves the yard with "
            f"battery level {start.battery_level} at {clock(start.end_s)}. "
            f"It needs {DEPARTURE_MINIMUM}.",
            timeline.vehicle_id,
            start.model_copy(update={"start_s": start.end_s}),
        )
        for timeline in timelines
        for start in _service_starts(timeline)
        if start.node_id == YARD and start.battery_level < DEPARTURE_MINIMUM
    ]


def _yard_return(last: TimedService) -> Conflict | None:
    if last.last_node_id == YARD:
        return None
    return Conflict(
        kind="yard_return",
        message=(
            f"{last.vehicle_id} ends the day at {last.last_node_id} at {clock(last.end_s)}, "
            "not in the yard. Add a service back to the yard."
        ),
        service_ids=[last.service_id],
        vehicle_ids=[last.vehicle_id],
        node_ids=[last.last_node_id],
        start_s=last.end_s,
        end_s=last.end_s,
        block_ids=[],
        level="warning",
    )


def detect_yard_return_conflicts(services: Sequence[TimedService]) -> list[Conflict]:
    return [
        conflict
        for run in runs_by_vehicle(services)
        if (
            conflict := _yard_return(
                max(run, key=lambda service: (service.end_s, service.service_id or 0))
            )
        )
    ]


def detect_conflicts(
    services: Sequence[Service], traversal_times: Mapping[str, int]
) -> list[Conflict]:
    timed = [time_service(service, traversal_times) for service in services]
    return detect_timed_conflicts(timed, compute_timeline(timed))


def detect_timed_conflicts(
    timed: Sequence[TimedService], timelines: Sequence[VehicleTimeline]
) -> list[Conflict]:
    return (
        detect_overlap_conflicts(timed)
        + detect_continuity_conflicts(timed)
        + detect_occupancy_conflicts(timelines)
        + detect_low_battery_conflicts(timelines)
        + detect_insufficient_charge_conflicts(timelines)
        + detect_yard_return_conflicts(timed)
    )


def _moved(conflict: Conflict, before: Sequence[Conflict]) -> Conflict:
    for earlier in before:
        if (earlier.kind, earlier.service_ids, earlier.node_ids) == (
            conflict.kind,
            conflict.service_ids,
            conflict.node_ids,
        ) and (earlier.start_s, earlier.end_s) != (conflict.start_s, conflict.end_s):
            return conflict.model_copy(
                update={
                    "message": (
                        f"{conflict.message} This conflict existed before the change, from "
                        f"{clock(earlier.start_s)} to {clock(earlier.end_s)}. Its times moved."
                    )
                }
            )
    return conflict


def new_conflicts(before: Sequence[Conflict], after: Sequence[Conflict]) -> list[Conflict]:
    return [_moved(conflict, before) for conflict in after if conflict not in before]

from collections.abc import Mapping, Sequence
from functools import lru_cache
from typing import Annotated

from pydantic import BaseModel, Field

from scheduler.domain.conflicts.conflict import Conflict, detect_conflicts, errors
from scheduler.domain.schedule.service import (
    MAX_START_S,
    PathNode,
    Service,
    StartTime,
    TimedService,
    is_platform,
    time_service,
)
from scheduler.domain.timeline.timeline import (
    BATTERY_COST,
    CHARGE_RATE_S,
    DEPARTURE_MINIMUM,
    LOW_BATTERY_THRESHOLD,
    MAX_BATTERY_LEVEL,
    START_BATTERY_LEVEL,
)
from scheduler.domain.track.track_map import BLOCKS, YARD

STOP_TIME_S = 60
BATTERY_MARGIN = 5
SHIFT_PLATFORM = "P1A"
YARD_BLOCK = "B1"
LOOP_NODE_IDS = (
    "P1A",
    "B3",
    "B5",
    "P2A",
    "B6",
    "B7",
    "P3A",
    "B10",
    "B11",
    "P2B",
    "B12",
    "B13",
    "P1A",
)
STATIONS = {"S1": ("P1A", "P1B"), "S2": ("P2A", "P2B"), "S3": ("P3A", "P3B")}
LOOP_BLOCK_COUNT = sum(node_id in BLOCKS for node_id in LOOP_NODE_IDS)
SHIFT_FLOOR = LOW_BATTERY_THRESHOLD + BATTERY_MARGIN
PROBE_LOOPS_PER_LANE = 12
MAX_INTERVAL_S = MAX_START_S

LOOP_PATH = [
    PathNode(node_id=node_id, stop_time_s=(STOP_TIME_S if index else 0))
    if is_platform(node_id)
    else PathNode(node_id=node_id)
    for index, node_id in enumerate(LOOP_NODE_IDS)
]
YARD_OUT_PATH = [
    PathNode(node_id=YARD),
    PathNode(node_id=YARD_BLOCK),
    PathNode(node_id=SHIFT_PLATFORM, stop_time_s=0),
]
YARD_IN_PATH = YARD_OUT_PATH[::-1]

DepartureInterval = Annotated[int, Field(strict=True, ge=1, le=MAX_INTERVAL_S)]
TraversalTimes = Mapping[str, int]


class GenerationInput(BaseModel):
    interval_s: DepartureInterval
    start_s: StartTime
    end_s: StartTime


class StationWait(BaseModel):
    station_id: str
    first_departure_s: int | None
    maximum_wait_s: int
    within_interval: bool


class GenerationPreview(BaseModel):
    interval_s: int
    spacing_s: int
    fleet_size: int
    services: list[TimedService]
    station_waits: list[StationWait]
    conflicts: list[Conflict]


class GenerationFieldError(Exception):
    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field


class IntervalBelowMinimumError(GenerationFieldError):
    def __init__(self, minimum_s: int) -> None:
        super().__init__("interval_s", f"Enter an interval of at least {interval_text(minimum_s)}.")
        self.minimum_s = minimum_s


class GenerationError(Exception):
    pass


def interval_text(seconds: int) -> str:
    return f"{seconds // 60} min {seconds % 60} s"


def _timed_loop(traversal_times: TraversalTimes) -> TimedService:
    return time_service(Service(vehicle_id="V1", start_s=0, path=LOOP_PATH), traversal_times)


def _loop_s(traversal_times: TraversalTimes) -> int:
    return _timed_loop(traversal_times).end_s


def _first_departure_offset_s(traversal_times: TraversalTimes) -> int:
    departures = _departures([_timed_loop(traversal_times)])
    return max(min(times) for times in departures.values())


def _lane_count(spacing_s: int, traversal_times: TraversalTimes) -> int:
    cycle_s = _loop_s(traversal_times) + 2 * traversal_times[YARD_BLOCK]
    return -(-cycle_s // spacing_s)


def _shift_loops(level: int) -> int:
    yard_cost = 2 * BATTERY_COST
    return (level - yard_cost - SHIFT_FLOOR) // (LOOP_BLOCK_COUNT * BATTERY_COST)


MAX_SHIFT_LOOPS = _shift_loops(MAX_BATTERY_LEVEL)


class _Vehicle:
    def __init__(self, number: int) -> None:
        self.vehicle_id = f"V{number}"
        self.back_s: int | None = None
        self.level = START_BATTERY_LEVEL

    def level_at(self, time_s: int) -> int | None:
        if self.back_s is None:
            return self.level
        if self.back_s > time_s:
            return None
        return min(MAX_BATTERY_LEVEL, self.level + (time_s - self.back_s) // CHARGE_RATE_S)


def build_services(
    loop_starts: Sequence[int],
    fleet_size: int,
    traversal_times: TraversalTimes,
    shift_loops: int | None = None,
) -> list[Service] | None:
    longest = MAX_SHIFT_LOOPS if shift_loops is None else shift_loops
    spacing_s = loop_starts[1] - loop_starts[0] if len(loop_starts) > 1 else MAX_INTERVAL_S
    lane_count = _lane_count(spacing_s, traversal_times)
    lanes = [lane for index in range(lane_count) if (lane := list(loop_starts[index::lane_count]))]
    yard_s = traversal_times[YARD_BLOCK]
    loop_s = _loop_s(traversal_times)
    vehicles = [_Vehicle(number) for number in range(1, fleet_size + 1)]
    services: list[Service] = []
    while lanes:
        lane = min(lanes, key=lambda loops: loops[0])
        out_s = lane[0] - yard_s
        ready = [
            (vehicle, level)
            for vehicle in vehicles
            if (level := vehicle.level_at(out_s)) is not None and level >= DEPARTURE_MINIMUM
        ]
        if not ready:
            return None
        vehicle, level = ready[0]
        shift = lane[: min(longest, _shift_loops(level))]
        del lane[: len(shift)]
        if not lane:
            lanes.remove(lane)
        in_s = shift[-1] + loop_s
        services.append(Service(vehicle_id=vehicle.vehicle_id, start_s=out_s, path=YARD_OUT_PATH))
        services.extend(
            Service(vehicle_id=vehicle.vehicle_id, start_s=start_s, path=LOOP_PATH)
            for start_s in shift
        )
        services.append(Service(vehicle_id=vehicle.vehicle_id, start_s=in_s, path=YARD_IN_PATH))
        vehicle.back_s = in_s + yard_s
        vehicle.level = level - BATTERY_COST * (2 + LOOP_BLOCK_COUNT * len(shift))
    return sorted(services, key=lambda service: (service.start_s, int(service.vehicle_id[1:])))


def _probe_passes(spacing_s: int, traversal_times: TraversalTimes) -> bool:
    lanes = _lane_count(spacing_s, traversal_times)
    first_s = traversal_times[YARD_BLOCK]
    last_s = min(
        first_s + (lanes * PROBE_LOOPS_PER_LANE - 1) * spacing_s,
        MAX_START_S - _loop_s(traversal_times),
    )
    loop_starts = list(range(first_s, last_s + 1, spacing_s))
    for fleet_size in range(lanes, 4 * lanes + 3):
        services = build_services(loop_starts, fleet_size, traversal_times)
        if services is not None:
            return not errors(detect_conflicts(services, traversal_times))
    return False


TimesKey = tuple[tuple[str, int], ...]


def _key(traversal_times: TraversalTimes) -> TimesKey:
    return tuple(sorted(traversal_times.items()))


@lru_cache(maxsize=32)
def _minimum_interval(times: TimesKey) -> int:
    traversal_times = dict(times)
    lowest = max(
        STOP_TIME_S,
        *(traversal_times[node_id] for node_id in LOOP_NODE_IDS[1:-1] if node_id in BLOCKS),
    )
    highest = _loop_s(traversal_times) + 2 * traversal_times[YARD_BLOCK]
    for spacing_s in range(lowest, highest):
        if _probe(spacing_s, times):
            return spacing_s
    return highest


@lru_cache(maxsize=4096)
def _probe(spacing_s: int, times: TimesKey) -> bool:
    return _probe_passes(spacing_s, dict(times))


def minimum_interval(traversal_times: TraversalTimes) -> int:
    return _minimum_interval(_key(traversal_times))


def _departures(timed: Sequence[TimedService]) -> dict[str, list[int]]:
    departures: dict[str, list[int]] = {station_id: [] for station_id in STATIONS}
    for service in timed:
        if YARD in (service.first_node_id, service.last_node_id):
            continue
        for node in service.path[:-1]:
            for station_id, platforms in STATIONS.items():
                if node.node_id in platforms:
                    departures[station_id].append(node.departure_s)
    return departures


def station_waits(timed: Sequence[TimedService], request: GenerationInput) -> list[StationWait]:
    waits = []
    for station_id, times in _departures(timed).items():
        inside = sorted(time_s for time_s in times if request.start_s <= time_s <= request.end_s)
        points = [request.start_s, *inside, request.end_s]
        maximum_wait_s = max(b - a for a, b in zip(points, points[1:], strict=False))
        waits.append(
            StationWait(
                station_id=station_id,
                first_departure_s=inside[0] if inside else None,
                maximum_wait_s=maximum_wait_s,
                within_interval=maximum_wait_s <= request.interval_s,
            )
        )
    return waits


def _check_window(request: GenerationInput) -> None:
    if request.end_s <= request.start_s:
        raise GenerationFieldError("end_s", "The end time must be after the start time.")
    if request.end_s - request.start_s < request.interval_s:
        raise GenerationFieldError(
            "end_s", "The generation window must be at least one departure interval long."
        )


def loop_starts(
    spacing_s: int, request: GenerationInput, traversal_times: TraversalTimes
) -> list[int]:
    first_s = request.start_s + min(0, spacing_s - _first_departure_offset_s(traversal_times))
    return list(range(first_s, request.end_s, spacing_s))


EARLY_START_REASON = "The first yard service would start before 00:00:00. Start the window later."


def _fits_the_day(starts: Sequence[int], traversal_times: TraversalTimes) -> str | None:
    if starts[0] - traversal_times[YARD_BLOCK] < 0:
        return EARLY_START_REASON
    if starts[-1] + _loop_s(traversal_times) > MAX_START_S:
        return "The last yard service would start after 23:59:59. End the window earlier."
    return None


def _attempt(
    spacing_s: int, request: GenerationInput, traversal_times: TraversalTimes
) -> GenerationPreview | str:
    starts = loop_starts(spacing_s, request, traversal_times)
    if reason := _fits_the_day(starts, traversal_times):
        return reason
    lanes = _lane_count(spacing_s, traversal_times)
    attempt: GenerationPreview | str = "No fleet of vehicles can run these departures."
    for fleet_size in range(lanes, 4 * lanes + 3):
        for shift_loops in range(MAX_SHIFT_LOOPS, 0, -1):
            result = _shift_attempt(
                spacing_s, starts, fleet_size, shift_loops, request, traversal_times
            )
            if result is None:
                continue
            if not result.conflicts:
                return result
            if isinstance(attempt, str):
                attempt = result
    return attempt


def _shift_attempt(
    spacing_s: int,
    starts: Sequence[int],
    fleet_size: int,
    shift_loops: int,
    request: GenerationInput,
    traversal_times: TraversalTimes,
) -> GenerationPreview | None:
    services = build_services(starts, fleet_size, traversal_times, shift_loops)
    if services is None:
        return None
    timed = [time_service(service, traversal_times) for service in services]
    return GenerationPreview(
        interval_s=request.interval_s,
        spacing_s=spacing_s,
        fleet_size=fleet_size,
        services=timed,
        station_waits=station_waits(timed, request),
        conflicts=detect_conflicts(services, traversal_times),
    )


def generate(request: GenerationInput, traversal_times: TraversalTimes) -> GenerationPreview:
    minimum_s = minimum_interval(traversal_times)
    if request.interval_s < minimum_s:
        raise IntervalBelowMinimumError(minimum_s)
    _check_window(request)
    first: GenerationPreview | str | None = None
    for spacing_s in range(request.interval_s, minimum_s - 1, -1):
        if not _probe(spacing_s, _key(traversal_times)):
            continue
        attempt = _attempt(spacing_s, request, traversal_times)
        if isinstance(attempt, GenerationPreview) and not attempt.conflicts:
            return attempt
        if first is None or (isinstance(first, str) and isinstance(attempt, GenerationPreview)):
            first = attempt
        if attempt == EARLY_START_REASON:
            break
    if isinstance(first, GenerationPreview):
        return first
    raise GenerationError(first or "No spacing at or below the departure interval works.")

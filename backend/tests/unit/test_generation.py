import random
import time

import pytest

from scheduler.domain.conflicts.conflict import detect_conflicts
from scheduler.domain.generation import generation
from scheduler.domain.generation.generation import (
    GenerationError,
    GenerationFieldError,
    GenerationInput,
    GenerationPreview,
    IntervalBelowMinimumError,
    build_services,
    generate,
    loop_starts,
    minimum_interval,
)
from scheduler.domain.schedule.service import Service, TimedService
from scheduler.domain.timeline.timeline import compute_timeline
from scheduler.domain.track.track_map import BLOCKS, YARD

DEFAULT_TIMES = {block_id: 30 for block_id in BLOCKS}
RANDOM_TIMES = dict(
    zip(BLOCKS, random.Random(8).choices(range(10, 91), k=len(BLOCKS)), strict=True)
)
SLOW_BLOCK_TIMES = {**DEFAULT_TIMES, "B6": 600}
TIMES = {"all 30 s": DEFAULT_TIMES, "random": RANDOM_TIMES, "B6 at 600 s": SLOW_BLOCK_TIMES}
WINDOWS = {
    "1 hour": (8 * 3600, 9 * 3600),
    "4 hours": (8 * 3600, 12 * 3600),
    "08:00 to 18:00": (8 * 3600, 18 * 3600),
    "06:00 to 23:00": (6 * 3600, 23 * 3600),
}
INTERVALS = (None, 120, 180, 300, 600, 900, 1800)
STATION_PLATFORMS = {"S1": ("P1A", "P1B"), "S2": ("P2A", "P2B"), "S3": ("P3A", "P3B")}
EXAMPLE = GenerationInput(interval_s=300, start_s=8 * 3600, end_s=18 * 3600)


def _saved(services: list[TimedService]) -> list[Service]:
    return [Service.model_validate(service.model_dump()) for service in services]


def _all_conflicts(preview: GenerationPreview, traversal_times: dict[str, int]) -> list:
    return detect_conflicts(_saved(preview.services), traversal_times)


def _passenger_departures(services: list[TimedService], platforms: tuple[str, ...]) -> list[int]:
    return sorted(
        node.departure_s
        for service in services
        if service.first_node_id != YARD and service.last_node_id != YARD
        for node in service.path[:-1]
        if node.node_id in platforms
    )


def _largest_wait(services: list[TimedService], start_s: int, end_s: int) -> int:
    largest = 0
    for platforms in STATION_PLATFORMS.values():
        inside = [t for t in _passenger_departures(services, platforms) if start_s <= t <= end_s]
        points = [start_s, *inside, end_s]
        largest = max(
            largest, *(later - earlier for earlier, later in zip(points, points[1:], strict=False))
        )
    return largest


def test_example_case_has_no_conflict_and_starts_and_ends_each_vehicle_in_the_yard() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)

    assert _all_conflicts(preview, DEFAULT_TIMES) == []
    assert preview.conflicts == []
    timelines = compute_timeline(preview.services)
    assert len(timelines) == preview.fleet_size
    for timeline in timelines:
        assert timeline.battery_levels[0].level == 80
    vehicles = {service.vehicle_id for service in preview.services}
    for vehicle_id in vehicles:
        own = [service for service in preview.services if service.vehicle_id == vehicle_id]
        assert own[0].first_node_id == YARD
        assert own[-1].last_node_id == YARD
    loops = [
        service
        for service in preview.services
        if YARD not in (service.first_node_id, service.last_node_id)
    ]
    assert min(service.start_s for service in loops) == EXAMPLE.start_s
    assert max(service.start_s for service in loops) <= EXAMPLE.end_s


def test_example_case_keeps_each_station_wait_at_or_below_the_interval() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)

    assert _largest_wait(preview.services, EXAMPLE.start_s, EXAMPLE.end_s) <= EXAMPLE.interval_s
    assert all(wait.maximum_wait_s <= EXAMPLE.interval_s for wait in preview.station_waits)
    assert [wait.station_id for wait in preview.station_waits] == ["S1", "S2", "S3"]


def test_generator_keeps_a_battery_margin_of_five_units() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)

    for timeline in compute_timeline(preview.services):
        entered = [i for i in timeline.occupancy_intervals if i.node_id in BLOCKS]
        assert min(interval.battery_level for interval in entered) >= 35


@pytest.mark.parametrize("times_name", TIMES)
@pytest.mark.parametrize("window_name", WINDOWS)
@pytest.mark.parametrize("interval_s", INTERVALS)
def test_parameter_sweep_gives_a_result_without_conflict_or_an_error_with_a_reason(
    times_name: str, window_name: str, interval_s: int | None
) -> None:
    traversal_times = TIMES[times_name]
    start_s, end_s = WINDOWS[window_name]
    request = GenerationInput(
        interval_s=interval_s or minimum_interval(traversal_times), start_s=start_s, end_s=end_s
    )

    try:
        preview = generate(request, traversal_times)
    except (GenerationFieldError, GenerationError) as error:
        assert str(error)
        return

    assert _all_conflicts(preview, traversal_times) == []
    assert _largest_wait(preview.services, start_s, end_s) <= request.interval_s
    assert preview.spacing_s <= request.interval_s


def test_minimum_interval_works_and_one_second_less_names_the_minimum() -> None:
    minimum_s = minimum_interval(DEFAULT_TIMES)
    request = EXAMPLE.model_copy(update={"interval_s": minimum_s})

    assert minimum_s == 140
    assert _all_conflicts(generate(request, DEFAULT_TIMES), DEFAULT_TIMES) == []
    with pytest.raises(IntervalBelowMinimumError) as error:
        generate(request.model_copy(update={"interval_s": minimum_s - 1}), DEFAULT_TIMES)
    assert error.value.field == "interval_s"
    assert str(error.value) == "Enter an interval of at least 2 min 20 s."


@pytest.mark.parametrize(
    ("start_s", "end_s"),
    [(18 * 3600, 8 * 3600), (8 * 3600, 8 * 3600), (8 * 3600, 8 * 3600 + 299)],
)
def test_bad_window_names_the_end_time(start_s: int, end_s: int) -> None:
    with pytest.raises(GenerationFieldError) as error:
        generate(GenerationInput(interval_s=300, start_s=start_s, end_s=end_s), DEFAULT_TIMES)

    assert error.value.field == "end_s"


def test_same_input_gives_same_result() -> None:
    assert generate(EXAMPLE, DEFAULT_TIMES) == generate(EXAMPLE, DEFAULT_TIMES)


def test_example_case_uses_the_smallest_fleet() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)
    starts = loop_starts(preview.spacing_s, EXAMPLE, DEFAULT_TIMES)

    smaller = build_services(starts, preview.fleet_size - 1, DEFAULT_TIMES)

    assert smaller is None or detect_conflicts(smaller, DEFAULT_TIMES) != []


def test_longest_window_at_the_minimum_interval_finishes_in_five_seconds() -> None:
    generation._minimum_interval.cache_clear()
    generation._probe.cache_clear()
    started = time.perf_counter()

    request = GenerationInput(
        interval_s=minimum_interval(DEFAULT_TIMES), start_s=6 * 3600, end_s=23 * 3600
    )
    preview = generate(request, DEFAULT_TIMES)
    conflicts = _all_conflicts(preview, DEFAULT_TIMES)

    assert conflicts == []
    assert time.perf_counter() - started <= 5

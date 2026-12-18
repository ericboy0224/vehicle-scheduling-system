import random
import time

import pytest

from scheduler.domain.conflicts.conflict import detect_conflicts
from scheduler.domain.generation import generation
from scheduler.domain.generation.generation import (
    LOOP_PATH,
    MAX_SHIFT_LOOPS,
    YARD_IN_PATH,
    YARD_OUT_PATH,
    GenerationError,
    GenerationFieldError,
    GenerationInput,
    GenerationPreview,
    IntervalBelowMinimumError,
    build_services,
    generate,
    loop_starts,
    minimum_interval,
    station_waits,
)
from scheduler.domain.schedule.service import MAX_START_S, Service, TimedService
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
    assert all(wait.within_interval for wait in preview.station_waits)
    assert [wait.station_id for wait in preview.station_waits] == ["S1", "S2", "S3"]


def test_station_wait_above_the_interval_is_not_within_the_interval() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)
    shorter = EXAMPLE.model_copy(update={"interval_s": 240})

    waits = station_waits(preview.services, shorter)

    assert [(wait.station_id, wait.within_interval) for wait in waits] == [
        ("S1", False),
        ("S2", True),
        ("S3", False),
    ]


def test_generator_keeps_a_battery_margin_of_five_units() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)

    for timeline in compute_timeline(preview.services):
        entered = [i for i in timeline.occupancy_intervals if i.node_id in BLOCKS]
        assert min(interval.battery_level for interval in entered) >= 35


def _sweep_expects_a_preview(
    traversal_times: dict[str, int], window_name: str, interval_s: int
) -> bool:
    start_s, end_s = WINDOWS[window_name]
    window_is_valid = end_s > start_s and end_s - start_s >= interval_s
    return interval_s >= minimum_interval(traversal_times) and window_is_valid


@pytest.mark.parametrize("times_name", TIMES)
@pytest.mark.parametrize("window_name", WINDOWS)
@pytest.mark.parametrize("interval_s", INTERVALS)
def test_parameter_sweep_gives_a_preview_without_conflict_unless_the_input_is_invalid(
    times_name: str, window_name: str, interval_s: int | None
) -> None:
    traversal_times = TIMES[times_name]
    start_s, end_s = WINDOWS[window_name]
    request = GenerationInput(
        interval_s=interval_s or minimum_interval(traversal_times), start_s=start_s, end_s=end_s
    )

    if not _sweep_expects_a_preview(traversal_times, window_name, request.interval_s):
        with pytest.raises(GenerationFieldError) as error:
            generate(request, traversal_times)
        assert str(error.value)
        return

    preview = generate(request, traversal_times)

    assert preview.conflicts == []
    assert _all_conflicts(preview, traversal_times) == []
    assert _largest_wait(preview.services, start_s, end_s) <= request.interval_s
    assert preview.spacing_s <= request.interval_s


def test_parameter_sweep_expects_a_preview_in_at_least_sixty_cells() -> None:
    previews = sum(
        _sweep_expects_a_preview(times, window_name, interval_s or minimum_interval(times))
        for times in TIMES.values()
        for window_name in WINDOWS
        for interval_s in INTERVALS
    )

    assert previews >= 60


def test_any_input_that_the_schema_accepts_gives_a_preview_or_a_named_error() -> None:
    rng = random.Random(31)
    times_sets = [*TIMES.values(), {block_id: rng.randint(1, 3600) for block_id in BLOCKS}]
    previews = 0
    for _ in range(150):
        request = GenerationInput(
            interval_s=rng.randint(1, MAX_START_S),
            start_s=rng.randint(0, MAX_START_S),
            end_s=rng.randint(0, MAX_START_S),
        )
        traversal_times = rng.choice(times_sets)
        try:
            preview = generate(request, traversal_times)
        except (GenerationError, GenerationFieldError) as error:
            assert str(error)
            continue
        assert preview.spacing_s <= request.interval_s
        previews += 1

    assert previews > 0


@pytest.mark.parametrize(("interval_s", "start_s"), [(20000, 0), (20000, 3600), (MAX_START_S, 0)])
def test_a_large_interval_gives_a_preview_or_a_named_error(interval_s: int, start_s: int) -> None:
    request = GenerationInput(interval_s=interval_s, start_s=start_s, end_s=MAX_START_S)

    try:
        generate(request, DEFAULT_TIMES)
    except (GenerationError, GenerationFieldError) as error:
        assert str(error)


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


def _shift_lengths(services: list[TimedService]) -> list[int]:
    lengths = []
    loops: dict[str, int] = {}
    for service in services:
        if service.first_node_id == YARD:
            loops[service.vehicle_id] = 0
        elif service.last_node_id == YARD:
            lengths.append(loops[service.vehicle_id])
        else:
            loops[service.vehicle_id] += 1
    return lengths


def test_example_case_uses_three_vehicles_with_the_longest_shifts_that_work() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)

    assert MAX_SHIFT_LOOPS == 7
    assert preview.fleet_size == 3
    assert set(_shift_lengths(preview.services)) == {3}


@pytest.mark.parametrize("shift_loops", range(1, MAX_SHIFT_LOOPS + 1))
def test_example_case_with_one_vehicle_less_fails_for_each_shift_length(shift_loops: int) -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)
    starts = loop_starts(preview.spacing_s, EXAMPLE, DEFAULT_TIMES)

    smaller = build_services(starts, preview.fleet_size - 1, DEFAULT_TIMES, shift_loops)

    assert smaller is None or detect_conflicts(smaller, DEFAULT_TIMES) != []


def test_example_case_with_the_chosen_fleet_fails_for_longer_shifts() -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)
    starts = loop_starts(preview.spacing_s, EXAMPLE, DEFAULT_TIMES)

    for shift_loops in range(4, MAX_SHIFT_LOOPS + 1):
        services = build_services(starts, preview.fleet_size, DEFAULT_TIMES, shift_loops)
        assert services is None or detect_conflicts(services, DEFAULT_TIMES) != []


def _hand_built_shifts(starts: list[int], lane_count: int, shift_loops: int) -> list[list[int]]:
    lanes = [starts[index::lane_count] for index in range(lane_count)]
    shifts = [
        lane[index : index + shift_loops]
        for lane in lanes
        for index in range(0, len(lane), shift_loops)
    ]
    return sorted(shifts, key=lambda shift: shift[0])


@pytest.mark.parametrize("shift_loops", range(1, MAX_SHIFT_LOOPS + 1))
def test_example_case_with_one_vehicle_less_by_hand_has_a_conflict(shift_loops: int) -> None:
    preview = generate(EXAMPLE, DEFAULT_TIMES)
    starts = loop_starts(preview.spacing_s, EXAMPLE, DEFAULT_TIMES)
    yard_s = DEFAULT_TIMES["B1"]
    loop_s = 8 * 30 + 4 * 60
    vehicle_count = preview.fleet_size - 1
    services = []
    for number, shift in enumerate(
        _hand_built_shifts(starts, lane_count=2, shift_loops=shift_loops)
    ):
        vehicle_id = f"V{number % vehicle_count + 1}"
        services.append(
            Service(vehicle_id=vehicle_id, start_s=shift[0] - yard_s, path=YARD_OUT_PATH)
        )
        services.extend(
            Service(vehicle_id=vehicle_id, start_s=start_s, path=LOOP_PATH) for start_s in shift
        )
        services.append(
            Service(vehicle_id=vehicle_id, start_s=shift[-1] + loop_s, path=YARD_IN_PATH)
        )

    assert preview.fleet_size == 3
    assert preview.spacing_s == EXAMPLE.interval_s
    assert sorted(s.start_s for s in services if s.path == LOOP_PATH) == starts
    assert detect_conflicts(services, DEFAULT_TIMES) != []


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

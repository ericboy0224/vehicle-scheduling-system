import pytest

from scheduler.app.use_cases.generation import (
    ScheduleChangedError,
    apply_generation,
    dry_run_generation,
    read_minimum_interval,
)
from scheduler.domain.generation.generation import GenerationInput
from scheduler.domain.schedule.service import PathNode, ServiceInput

EXAMPLE = GenerationInput(interval_s=300, start_s=28800, end_s=64800)
OLD = ServiceInput(
    vehicle_id="V9",
    start_s=3600,
    path=[PathNode(node_id="Y"), PathNode(node_id="B2"), PathNode(node_id="P1B", stop_time_s=60)],
)


class FakeEvents:
    def __init__(self, version: str) -> None:
        self.current = version

    def version(self) -> str:
        return self.current


def test_minimum_interval_reads_the_traversal_times(unit_of_work) -> None:
    assert read_minimum_interval(unit_of_work) == 140


def test_dry_run_counts_the_removed_services_and_saves_nothing(unit_of_work) -> None:
    unit_of_work.services.add(OLD)

    preview, removed = dry_run_generation(unit_of_work, EXAMPLE)

    assert (len(preview.services), removed) == (160, 1)
    assert len(unit_of_work.services.list_all()) == 1
    assert unit_of_work.events == []


def test_apply_locks_first_replaces_the_schedule_and_commits_once(unit_of_work) -> None:
    unit_of_work.services.add(OLD)

    saved = apply_generation(unit_of_work, FakeEvents("v1"), EXAMPLE, "v1")

    assert len(saved) == 160
    assert all(service.service_id is not None for service in saved)
    assert OLD.vehicle_id not in {service.vehicle_id for service in saved}
    assert unit_of_work.events == ["lock", "commit"]


def test_apply_with_another_version_commits_nothing(unit_of_work) -> None:
    with pytest.raises(ScheduleChangedError):
        apply_generation(unit_of_work, FakeEvents("v2"), EXAMPLE, "v1")

    assert unit_of_work.commits == 0

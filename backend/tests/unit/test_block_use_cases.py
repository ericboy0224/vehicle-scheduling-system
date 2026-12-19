import pytest

from scheduler.app.use_cases.blocks import (
    change_traversal_times,
    dry_run_traversal_times,
    list_blocks,
)
from scheduler.domain.conflicts.conflict import NewConflictError
from scheduler.domain.schedule.service import PathNode, ServiceInput
from scheduler.domain.track.block import (
    Block,
    DuplicateBlockError,
    EmptyChangesError,
    UnknownBlockError,
)


def _service(start_s: int, *node_ids: str, vehicle_id: str = "V1") -> ServiceInput:
    return ServiceInput(
        vehicle_id=vehicle_id,
        start_s=start_s,
        path=[
            PathNode(node_id=node_id, stop_time_s=0 if node_id.startswith("P") else None)
            for node_id in node_ids
        ],
    )


def _changes(*pairs: tuple[str, int]) -> list[Block]:
    return [Block(block_id=block_id, traversal_time_s=value) for block_id, value in pairs]


def test_list_blocks_uses_track_map_order(unit_of_work) -> None:
    assert [block.block_id for block in list_blocks(unit_of_work)] == [
        f"B{number}" for number in range(1, 15)
    ]


def test_dry_run_returns_no_new_conflicts_and_saves_nothing(unit_of_work) -> None:
    changes = _changes(("B2", 60), ("B10", 45), ("B14", 3600))

    assert dry_run_traversal_times(unit_of_work, changes) == (changes, [], [])
    assert unit_of_work.commits == 0
    assert all(block.traversal_time_s == 30 for block in unit_of_work.blocks.list_all())


def test_change_traversal_times_commits_all_changes_at_once(unit_of_work) -> None:
    result = change_traversal_times(unit_of_work, _changes(("B10", 45), ("B1", 90)))

    assert unit_of_work.events == ["lock", "commit"]
    assert [block.block_id for block in result] == [f"B{number}" for number in range(1, 15)]
    assert (result[0].traversal_time_s, result[9].traversal_time_s) == (90, 45)


@pytest.mark.parametrize("use_case", [dry_run_traversal_times, change_traversal_times])
@pytest.mark.parametrize(
    ("changes", "error"),
    [
        ([], EmptyChangesError),
        (_changes(("B1", 45), ("B1", 50)), DuplicateBlockError),
        (_changes(("B1", 45), ("B99", 30)), UnknownBlockError),
    ],
)
def test_invalid_changes_raise_and_save_nothing(unit_of_work, use_case, changes, error) -> None:
    with pytest.raises(error):
        use_case(unit_of_work, changes)

    assert unit_of_work.commits == 0
    assert all(block.traversal_time_s == 30 for block in unit_of_work.blocks.list_all())


def _chained_services(unit_of_work) -> None:
    unit_of_work.services.add(_service(0, "Y", "B1", "P1A"))
    unit_of_work.services.add(_service(30, "P1A", "B1", "Y"))


def test_dry_run_lists_changed_blocks_that_cause_each_new_conflict(unit_of_work) -> None:
    _chained_services(unit_of_work)

    _, [conflict], _ = dry_run_traversal_times(unit_of_work, _changes(("B5", 90), ("B1", 31)))

    assert (conflict.kind, conflict.service_ids, conflict.block_ids) == (
        "overlap",
        [101, 102],
        ["B1"],
    )


def test_change_traversal_times_rejects_new_conflict_and_saves_nothing(unit_of_work) -> None:
    _chained_services(unit_of_work)

    with pytest.raises(NewConflictError):
        change_traversal_times(unit_of_work, _changes(("B1", 31)))

    assert unit_of_work.events == ["lock"]
    assert unit_of_work.blocks.blocks["B1"].traversal_time_s == 30


def test_dry_run_leaves_out_blocks_that_keep_their_saved_value(unit_of_work) -> None:
    _chained_services(unit_of_work)
    unit_of_work.services.add(_service(1000, "Y", "B1", "P1A"))

    changes, conflicts, retimed = dry_run_traversal_times(
        unit_of_work, _changes(("B1", 30), ("B5", 90))
    )

    assert changes == _changes(("B5", 90))
    assert (conflicts, retimed) == ([], [])


def test_dry_run_lists_each_service_whose_times_change_by_start_time(unit_of_work) -> None:
    unit_of_work.services.add(_service(1000, "Y", "B1", "P1A"))
    unit_of_work.services.add(_service(0, "Y", "B2", "P1B"))
    unit_of_work.services.add(_service(500, "Y", "B1", "P1A"))

    _, _, retimed = dry_run_traversal_times(unit_of_work, _changes(("B1", 45)))

    assert [
        (before.service_id, before.end_s, after.service_id, after.end_s)
        for before, after in retimed
    ] == [(103, 530, 103, 545), (101, 1030, 101, 1045)]


def test_dry_run_and_apply_find_a_new_occupancy_conflict(unit_of_work) -> None:
    unit_of_work.services.add(_service(0, "Y", "B1", "P1A", "B1", "Y"))
    unit_of_work.services.add(_service(60, "Y", "B2", "P1B", "B2", "Y", vehicle_id="V2"))

    _, conflicts, _ = dry_run_traversal_times(unit_of_work, _changes(("B1", 31)))

    assert [(c.kind, c.node_ids, c.block_ids) for c in conflicts] == [
        ("occupancy", ["B1", "B2"], ["B1"])
    ]
    with pytest.raises(NewConflictError):
        change_traversal_times(unit_of_work, _changes(("B1", 31)))
    assert unit_of_work.commits == 0


def test_dry_run_finds_a_new_insufficient_charge_conflict(unit_of_work) -> None:
    unit_of_work.services.add(_service(0, "Y", "B1", "P1A"))
    unit_of_work.services.add(_service(40, "P1A", "B1", "Y"))
    unit_of_work.services.add(_service(94, "Y", "B1", "P1A"))

    _, conflicts, _ = dry_run_traversal_times(unit_of_work, _changes(("B1", 31)))

    assert [(c.kind, c.service_ids, c.block_ids) for c in conflicts] == [
        ("insufficient_charge", [103], ["B1"]),
        ("yard_return", [103], ["B1"]),
    ]

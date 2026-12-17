import pytest

from scheduler.app.use_cases.blocks import (
    change_traversal_times,
    dry_run_traversal_times,
    list_blocks,
)
from scheduler.domain.track.block import (
    Block,
    DuplicateBlockError,
    EmptyChangesError,
    UnknownBlockError,
)


class FakeBlockRepo:
    def __init__(self) -> None:
        self.blocks = {
            f"B{number}": Block(block_id=f"B{number}", traversal_time_s=30)
            for number in (14, 2, 10, 1, *range(3, 10), 11, 12, 13)
        }

    def list_all(self) -> list[Block]:
        return list(self.blocks.values())

    def save_all(self, blocks: list[Block]) -> None:
        self.blocks.update({block.block_id: block for block in blocks})


class FakeUnitOfWork:
    def __init__(self) -> None:
        self.blocks = FakeBlockRepo()
        self.commits = 0

    def commit(self) -> None:
        self.commits += 1


def _changes(*pairs: tuple[str, int]) -> list[Block]:
    return [Block(block_id=block_id, traversal_time_s=value) for block_id, value in pairs]


def test_list_blocks_uses_track_map_order() -> None:
    assert [block.block_id for block in list_blocks(FakeUnitOfWork())] == [
        f"B{number}" for number in range(1, 15)
    ]


def test_dry_run_returns_no_new_conflicts_and_saves_nothing() -> None:
    unit_of_work = FakeUnitOfWork()

    conflicts = dry_run_traversal_times(
        unit_of_work, _changes(("B2", 60), ("B10", 45), ("B14", 3600))
    )

    assert conflicts == []
    assert unit_of_work.commits == 0
    assert all(block.traversal_time_s == 30 for block in unit_of_work.blocks.list_all())


def test_change_traversal_times_commits_all_changes_at_once() -> None:
    unit_of_work = FakeUnitOfWork()

    result = change_traversal_times(unit_of_work, _changes(("B10", 45), ("B1", 90)))

    assert unit_of_work.commits == 1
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
def test_invalid_changes_raise_and_save_nothing(use_case, changes, error) -> None:
    unit_of_work = FakeUnitOfWork()

    with pytest.raises(error):
        use_case(unit_of_work, changes)

    assert unit_of_work.commits == 0
    assert all(block.traversal_time_s == 30 for block in unit_of_work.blocks.list_all())

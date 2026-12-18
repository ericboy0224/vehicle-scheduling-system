import pytest
from pydantic import ValidationError

from scheduler.domain.track.block import (
    Block,
    DuplicateBlockError,
    EmptyChangesError,
    UnknownBlockError,
    check_traversal_time_changes,
    traversal_times_by_block,
)


@pytest.mark.parametrize("value", [1, 30, 3600])
def test_block_accepts_traversal_time_in_range(value: int) -> None:
    assert Block(block_id="B1", traversal_time_s=value).traversal_time_s == value


@pytest.mark.parametrize("value", [0, -5, 3601, 30.5, 30.0, "30", True])
def test_block_rejects_traversal_time_out_of_range_or_not_whole(value: object) -> None:
    with pytest.raises(ValidationError):
        Block(block_id="B1", traversal_time_s=value)


def _changes(*block_ids: str) -> list[Block]:
    return [Block(block_id=block_id, traversal_time_s=30) for block_id in block_ids]


def test_check_accepts_distinct_known_blocks() -> None:
    check_traversal_time_changes(_changes("B1", "B14", "B7"))


def test_check_rejects_empty_list() -> None:
    with pytest.raises(EmptyChangesError):
        check_traversal_time_changes([])


def test_check_rejects_duplicate_block_with_its_position() -> None:
    with pytest.raises(DuplicateBlockError) as error:
        check_traversal_time_changes(_changes("B1", "B2", "B1"))

    assert (error.value.block_id, error.value.position) == ("B1", 2)


@pytest.mark.parametrize("block_id", ["B15", "B0", "P1A", "Y"])
def test_check_rejects_unknown_block_with_its_position(block_id: str) -> None:
    with pytest.raises(UnknownBlockError) as error:
        check_traversal_time_changes(_changes("B1", block_id))

    assert (error.value.block_id, error.value.position) == (block_id, 1)


def test_traversal_times_by_block_maps_each_block_to_its_traversal_time() -> None:
    blocks = [Block(block_id="B1", traversal_time_s=30), Block(block_id="B2", traversal_time_s=45)]
    assert traversal_times_by_block(blocks) == {"B1": 30, "B2": 45}

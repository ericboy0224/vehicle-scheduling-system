import pytest

from scheduler.domain.track.adjacency import PathError, check_path


@pytest.mark.parametrize(
    "node_ids",
    [
        ["Y", "B1", "P1A"],
        ["P1A", "B1", "Y"],
        ["P2B", "B12", "B13", "P1A", "B3", "B5", "P2A"],
        ["Y", "B2", "P1B"],
        ["P1A", "B1", "Y", "B2", "P1B"],
    ],
)
def test_check_accepts_path_that_follows_adjacency_list(node_ids: list[str]) -> None:
    check_path(node_ids)


@pytest.mark.parametrize("node_ids", [[], ["Y"]])
def test_check_rejects_path_shorter_than_two_nodes(node_ids: list[str]) -> None:
    with pytest.raises(PathError) as error:
        check_path(node_ids)

    assert error.value.position is None


@pytest.mark.parametrize(
    ("node_ids", "position"),
    [
        (["Y", "B1", "P9"], 2),
        (["X", "B1"], 0),
    ],
)
def test_check_rejects_unknown_node_with_its_position(node_ids: list[str], position: int) -> None:
    with pytest.raises(PathError, match="does not exist") as error:
        check_path(node_ids)

    assert error.value.position == position


@pytest.mark.parametrize(
    ("node_ids", "position"),
    [
        (["P2A", "B5", "B3", "P1A"], 1),
        (["Y", "B1", "P1A", "B4"], 3),
        (["Y", "P1A"], 1),
        (["Y", "B1", "B1"], 2),
    ],
)
def test_check_rejects_step_that_adjacency_list_does_not_allow(
    node_ids: list[str], position: int
) -> None:
    with pytest.raises(PathError, match="does not allow") as error:
        check_path(node_ids)

    assert error.value.position == position


@pytest.mark.parametrize(
    ("node_ids", "position"),
    [
        (["Y", "B2"], 1),
        (["B1", "P1A"], 0),
        (["B3", "B5", "P2A"], 0),
        (["P2A", "B6", "B7"], 2),
    ],
)
def test_check_rejects_path_that_starts_or_ends_at_a_block(
    node_ids: list[str], position: int
) -> None:
    with pytest.raises(PathError, match="starts and ends at the yard or a platform") as error:
        check_path(node_ids)

    assert error.value.position == position

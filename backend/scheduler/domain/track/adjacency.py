from collections.abc import Sequence

from scheduler.domain.track.track_map import BLOCKS, LINKS, NODES

MIN_PATH_NODES = 2


class PathError(Exception):
    def __init__(self, message: str, position: int | None = None) -> None:
        super().__init__(message)
        self.position = position


def check_path(node_ids: Sequence[str]) -> None:
    if len(node_ids) < MIN_PATH_NODES:
        raise PathError(f"A path needs at least {MIN_PATH_NODES} nodes.")
    for position, node_id in enumerate(node_ids):
        if node_id not in NODES:
            raise PathError(f"Node {node_id} does not exist.", position)
    for position, (start, end) in enumerate(zip(node_ids, node_ids[1:], strict=False), start=1):
        if (start, end) not in LINKS:
            raise PathError(f"The adjacency list does not allow {start} to {end}.", position)
    for position in (0, len(node_ids) - 1):
        if node_ids[position] in BLOCKS:
            raise PathError(
                f"A path starts and ends at the yard or a platform, and {node_ids[position]} "
                "is a block.",
                position,
            )

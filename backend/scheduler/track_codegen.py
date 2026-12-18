import re
import sys
from collections.abc import Iterable
from pathlib import Path

from scheduler.domain.timeline.timeline import (
    DEPARTURE_MINIMUM,
    LOW_BATTERY_THRESHOLD,
    MAX_BATTERY_LEVEL,
    START_BATTERY_LEVEL,
)
from scheduler.domain.track.track_map import (
    BLOCKS,
    INTERLOCK_GROUPS,
    LINKS,
    PLATFORMS,
    YARD,
)


def _node_order(node_id: str) -> tuple[str, int, str]:
    letter, number, rest = re.fullmatch(r"([A-Z])(\d*)(.*)", node_id).groups()
    return letter, int(number or 0), rest


def _list(node_ids: Iterable[str]) -> str:
    return "[" + ", ".join(f"'{node_id}'" for node_id in node_ids) + "]"


def track_map_source() -> str:
    links = sorted(LINKS, key=lambda link: (_node_order(link[0]), _node_order(link[1])))
    groups = [sorted(group, key=_node_order) for group in INTERLOCK_GROUPS]
    lines = [
        f"export const yardId = '{YARD}';",
        f"export const platformIds = {_list(PLATFORMS)} as const;",
        f"export const blockIds = {_list(BLOCKS)} as const;",
        "export const nodeIds = [yardId, ...platformIds, ...blockIds] as const;",
        "export type NodeId = (typeof nodeIds)[number];",
        "export const adjacencyList: readonly (readonly [NodeId, NodeId])[] = [",
        *(f"  {_list(link)}," for link in links),
        "];",
        "export const interlockGroups: readonly (readonly NodeId[])[] = [",
        *(f"  {_list(group)}," for group in groups),
        "];",
        f"export const startBatteryLevel = {START_BATTERY_LEVEL};",
        f"export const maxBatteryLevel = {MAX_BATTERY_LEVEL};",
        f"export const lowBatteryThreshold = {LOW_BATTERY_THRESHOLD};",
        f"export const departureMinimum = {DEPARTURE_MINIMUM};",
    ]
    return "\n".join(lines) + "\n"


def write_track_map(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(track_map_source(), encoding="utf-8")


if __name__ == "__main__":
    write_track_map(Path(sys.argv[1]))

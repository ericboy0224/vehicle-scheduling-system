from pathlib import Path

from scheduler.track_codegen import track_map_source

TRACK_MAP_FILE = (
    Path(__file__).resolve().parents[3] / "frontend/src/app/domain/generated/track-map.ts"
)


def test_track_map_source_lists_every_link_and_interlock_group() -> None:
    source = track_map_source()
    assert source.count("\n  ['") == 28 + 3
    assert "  ['Y', 'B1'],\n" in source
    assert "  ['B13', 'P1A'],\n" in source
    assert "  ['B3', 'B4', 'B13', 'B14'],\n" in source
    assert "export const yardId = 'Y';\n" in source


def test_track_map_source_holds_the_battery_constants() -> None:
    source = track_map_source()
    assert "export const startBatteryLevel = 80;\n" in source
    assert "export const maxBatteryLevel = 100;\n" in source
    assert "export const lowBatteryThreshold = 30;\n" in source
    assert "export const departureMinimum = 80;\n" in source


def test_track_map_file_is_not_stale() -> None:
    assert TRACK_MAP_FILE.read_text(encoding="utf-8") == track_map_source(), (
        "The track map file is stale. Run make codegen."
    )

from collections.abc import Sequence

from pydantic import BaseModel

from scheduler.domain.schedule.service import TimedService, runs_by_vehicle
from scheduler.domain.track.track_map import BLOCKS, YARD

START_BATTERY_LEVEL = 80
MAX_BATTERY_LEVEL = 100
BATTERY_COST = 1
LOW_BATTERY_THRESHOLD = 30
DEPARTURE_MINIMUM = 80
CHARGE_RATE_S = 12
END_OF_DAY_S = 86400


class OccupancyInterval(BaseModel):
    node_id: str
    start_s: int
    end_s: int
    service_id: int | None
    idle: bool
    battery_level: int


class BatteryLevel(BaseModel):
    time_s: int
    level: int


class VehicleTimeline(BaseModel):
    vehicle_id: str
    occupancy_intervals: list[OccupancyInterval]
    battery_levels: list[BatteryLevel]


def _vehicle_timeline(run: list[TimedService], end_of_day_s: int) -> VehicleTimeline:
    level = START_BATTERY_LEVEL
    levels = [BatteryLevel(time_s=0, level=level)]
    intervals: list[OccupancyInterval] = []

    def hold(node_id: str, start_s: int, end_s: int, service_id: int | None) -> None:
        if start_s < end_s:
            intervals.append(
                OccupancyInterval(
                    node_id=node_id,
                    start_s=start_s,
                    end_s=end_s,
                    service_id=service_id,
                    idle=True,
                    battery_level=level,
                )
            )

    hold(YARD, 0, run[0].start_s, None)
    for previous, service in zip([None, *run], run, strict=False):
        if previous is not None:
            hold(previous.last_node_id, previous.end_s, service.start_s, previous.service_id)
            if previous.last_node_id == YARD:
                gained = min(
                    max(service.start_s - previous.end_s, 0) // CHARGE_RATE_S,
                    MAX_BATTERY_LEVEL - level,
                )
                for unit in range(1, gained + 1):
                    levels.append(
                        BatteryLevel(
                            time_s=previous.end_s + unit * CHARGE_RATE_S, level=level + unit
                        )
                    )
                level += gained
        for node in service.path:
            if node.node_id in BLOCKS:
                level -= BATTERY_COST
                levels.append(BatteryLevel(time_s=node.arrival_s, level=level))
            intervals.append(
                OccupancyInterval(
                    node_id=node.node_id,
                    start_s=node.arrival_s,
                    end_s=node.departure_s,
                    service_id=service.service_id,
                    idle=False,
                    battery_level=level,
                )
            )
    hold(run[-1].last_node_id, run[-1].end_s, end_of_day_s, run[-1].service_id)
    return VehicleTimeline(
        vehicle_id=run[0].vehicle_id,
        occupancy_intervals=sorted(intervals, key=lambda interval: interval.start_s),
        battery_levels=sorted(levels, key=lambda level: level.time_s),
    )


def compute_timeline(services: Sequence[TimedService]) -> list[VehicleTimeline]:
    end_of_day_s = max([END_OF_DAY_S, *(service.end_s for service in services)])
    return [_vehicle_timeline(run, end_of_day_s) for run in runs_by_vehicle(services)]

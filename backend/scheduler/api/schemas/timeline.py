from typing import Self

from pydantic import BaseModel

from scheduler.domain.conflicts.conflict import Conflict
from scheduler.domain.timeline import timeline


class OccupancyInterval(BaseModel):
    node_id: str
    start_s: int
    end_s: int
    service_id: int | None


class BatteryLevel(BaseModel):
    time_s: int
    level: int


class VehicleTimeline(BaseModel):
    vehicle_id: str
    occupancy_intervals: list[OccupancyInterval]
    battery_levels: list[BatteryLevel]

    @classmethod
    def of(cls, vehicle: timeline.VehicleTimeline) -> Self:
        return cls(
            vehicle_id=vehicle.vehicle_id,
            occupancy_intervals=[
                OccupancyInterval(
                    node_id=interval.node_id,
                    start_s=interval.start_s,
                    end_s=interval.end_s,
                    service_id=None if interval.idle else interval.service_id,
                )
                for interval in vehicle.occupancy_intervals
                if interval.start_s < interval.end_s
            ],
            battery_levels=[BatteryLevel(**level.model_dump()) for level in vehicle.battery_levels],
        )


class Timeline(BaseModel):
    vehicles: list[VehicleTimeline]
    conflicts: list[Conflict]

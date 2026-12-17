from collections.abc import Mapping, Sequence
from itertools import groupby
from typing import Annotated, Self

from pydantic import BaseModel, Field, model_validator

from scheduler.domain.track.adjacency import MIN_PATH_NODES
from scheduler.domain.track.block import MAX_TRAVERSAL_TIME_S
from scheduler.domain.track.track_map import YARD

MAX_START_S = 86399
MAX_STOP_TIME_S = MAX_TRAVERSAL_TIME_S

VehicleId = Annotated[str, Field(pattern=r"^V[1-9][0-9]{0,8}$")]
StartTime = Annotated[int, Field(strict=True, ge=0, le=MAX_START_S)]
StopTime = Annotated[int, Field(strict=True, ge=0, le=MAX_STOP_TIME_S)]


def is_platform(node_id: str) -> bool:
    return node_id.startswith("P")


def clock(seconds: int) -> str:
    return f"{seconds // 3600:02d}:{seconds % 3600 // 60:02d}:{seconds % 60:02d}"


class PathNode(BaseModel):
    node_id: str
    stop_time_s: StopTime | None = None

    @model_validator(mode="after")
    def _stop_time_only_at_platform(self) -> Self:
        if is_platform(self.node_id) and self.stop_time_s is None:
            raise ValueError(f"Platform {self.node_id} needs a stop time.")
        if not is_platform(self.node_id) and self.stop_time_s is not None:
            raise ValueError(f"Only a platform has a stop time, and {self.node_id} is not one.")
        return self


class ServiceInput(BaseModel):
    vehicle_id: VehicleId
    start_s: StartTime
    path: Annotated[list[PathNode], Field(min_length=MIN_PATH_NODES)]


class Service(ServiceInput):
    service_id: int | None = None


class UnknownServiceError(Exception):
    def __init__(self, service_id: int) -> None:
        super().__init__(f"Service {service_id} does not exist.")
        self.service_id = service_id


class TimedPathNode(PathNode):
    stop_time_s: StopTime | None
    arrival_s: int
    departure_s: int


class TimedService(BaseModel):
    service_id: int | None
    vehicle_id: str
    start_s: int
    end_s: int
    path: list[TimedPathNode]

    @property
    def first_node_id(self) -> str:
        return self.path[0].node_id

    @property
    def last_node_id(self) -> str:
        return self.path[-1].node_id


def _stay_s(node: PathNode, traversal_times: Mapping[str, int]) -> int:
    if node.stop_time_s is not None:
        return node.stop_time_s
    if node.node_id == YARD:
        return 0
    return traversal_times[node.node_id]


def time_service(service: Service, traversal_times: Mapping[str, int]) -> TimedService:
    path: list[TimedPathNode] = []
    arrival_s = service.start_s
    for node in service.path:
        departure_s = arrival_s + _stay_s(node, traversal_times)
        path.append(
            TimedPathNode(**node.model_dump(), arrival_s=arrival_s, departure_s=departure_s)
        )
        arrival_s = departure_s
    return TimedService(
        service_id=service.service_id,
        vehicle_id=service.vehicle_id,
        start_s=service.start_s,
        end_s=arrival_s,
        path=path,
    )


def runs_by_vehicle(services: Sequence[TimedService]) -> list[list[TimedService]]:
    ordered = sorted(
        services, key=lambda service: (service.vehicle_id, service.start_s, service.service_id or 0)
    )
    return [list(run) for _, run in groupby(ordered, key=lambda service: service.vehicle_id)]


def continues(previous: TimedService, following: TimedService) -> bool:
    return previous.last_node_id == following.first_node_id

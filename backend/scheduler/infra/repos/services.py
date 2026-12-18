from itertools import groupby

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from scheduler.domain.schedule.service import PathNode, Service, ServiceInput
from scheduler.infra.db.records import PathNodeRecord, ServiceRecord

MAX_SERVICE_ID = 2**31 - 1


class SqlServiceRepo:
    def __init__(self, session: Session) -> None:
        self._session = session

    def list_all(self) -> list[Service]:
        return self._load(select(ServiceRecord).order_by(ServiceRecord.service_id))

    def get(self, service_id: int) -> Service | None:
        if not 0 < service_id <= MAX_SERVICE_ID:
            return None
        services = self._load(select(ServiceRecord).where(ServiceRecord.service_id == service_id))
        return services[0] if services else None

    def add(self, service: ServiceInput) -> int:
        record = ServiceRecord(vehicle_id=service.vehicle_id, start_s=service.start_s)
        self._session.add(record)
        self._session.flush()
        self._add_path(record.service_id, service.path)
        return record.service_id

    def replace(self, service_id: int, service: ServiceInput) -> None:
        record = self._session.get_one(ServiceRecord, service_id)
        record.vehicle_id = service.vehicle_id
        record.start_s = service.start_s
        self._session.execute(delete(PathNodeRecord).where(PathNodeRecord.service_id == service_id))
        self._add_path(service_id, service.path)

    def delete(self, service_id: int) -> None:
        self._session.execute(delete(ServiceRecord).where(ServiceRecord.service_id == service_id))

    def delete_all(self) -> None:
        self._session.execute(delete(ServiceRecord))

    def _add_path(self, service_id: int, path: list[PathNode]) -> None:
        self._session.add_all(
            PathNodeRecord(service_id=service_id, seq=seq, **node.model_dump())
            for seq, node in enumerate(path)
        )
        self._session.flush()

    def _load(self, query) -> list[Service]:
        records = list(self._session.scalars(query))
        path_nodes = self._session.scalars(
            select(PathNodeRecord)
            .where(PathNodeRecord.service_id.in_([record.service_id for record in records]))
            .order_by(PathNodeRecord.service_id, PathNodeRecord.seq)
        )
        paths = {
            service_id: [PathNode(node_id=n.node_id, stop_time_s=n.stop_time_s) for n in nodes]
            for service_id, nodes in groupby(path_nodes, key=lambda node: node.service_id)
        }
        return [
            Service(
                service_id=record.service_id,
                vehicle_id=record.vehicle_id,
                start_s=record.start_s,
                path=paths.get(record.service_id, []),
            )
            for record in records
        ]

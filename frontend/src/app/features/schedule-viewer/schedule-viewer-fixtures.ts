import { type Conflict, type Service } from './schedule-viewer-store';

export const eight = 8 * 3600;

export function timed(
  serviceId: number,
  vehicleId: string,
  startS: number,
  nodeIds: string[],
): Service {
  let time = startS;
  const path = nodeIds.map((nodeId) => {
    const stay = nodeId.startsWith('B') ? 30 : nodeId.startsWith('P') ? 60 : 0;
    const node = {
      node_id: nodeId,
      stop_time_s: nodeId.startsWith('P') ? 60 : null,
      arrival_s: time,
      departure_s: time + stay,
    };
    time += stay;
    return node;
  });
  return { service_id: serviceId, vehicle_id: vehicleId, start_s: startS, end_s: time, path };
}

export const services = [
  timed(102, 'V1', eight + 360, ['P3A', 'B10', 'B11', 'P2B', 'B12', 'B13', 'P1A', 'B1', 'Y']),
  timed(101, 'V1', eight, ['Y', 'B1', 'P1A', 'B3', 'B5', 'P2A', 'B6', 'B7', 'P3A']),
  timed(201, 'V2', eight + 180, ['Y', 'B2', 'P1B', 'B4', 'B5', 'P2A', 'B6', 'B8', 'P3B']),
  timed(103, 'V1', eight + 1200, ['Y', 'B1', 'P1A', 'B3', 'B5', 'P2A']),
];

export class FakeServicesGateway {
  version = 'a-0';
  readonly reads: { resolve: (services: Service[]) => void; reject: (error: unknown) => void }[] =
    [];

  list(): Promise<{ services: Service[]; version: string }> {
    const version = this.version;
    return new Promise((resolve, reject) =>
      this.reads.push({ resolve: (services) => resolve({ services, version }), reject }),
    );
  }
}

export const occupancy: Conflict = {
  kind: 'occupancy',
  message: 'V1 (#103) and V2 (#201) are in B5 at the same time, 08:20:30 – 08:21:00.',
  service_ids: [103, 201],
  vehicle_ids: ['V1', 'V2'],
  node_ids: ['B5'],
  start_s: eight + 1230,
  end_s: eight + 1260,
  block_ids: [],
};

export const lowBattery: Conflict = {
  kind: 'low_battery',
  message: 'V1 (#103) enters B3 with battery level 29 at 08:21:00.',
  service_ids: [103],
  vehicle_ids: ['V1'],
  node_ids: ['B3'],
  start_s: eight + 1260,
  end_s: eight + 1260,
  block_ids: [],
};

export class FakeConflictsGateway {
  version = 'a-0';
  readonly reads: { resolve: (conflicts: Conflict[]) => void; reject: (error: unknown) => void }[] =
    [];

  list(): Promise<{ conflicts: Conflict[]; version: string }> {
    const version = this.version;
    return new Promise((resolve, reject) =>
      this.reads.push({ resolve: (conflicts) => resolve({ conflicts, version }), reject }),
    );
  }
}

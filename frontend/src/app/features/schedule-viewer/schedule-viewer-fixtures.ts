import { eight, timed } from '../../shared/gantt-chart/gantt-chart-fixtures';
import { type Conflict, type Service } from './schedule-viewer-store';

export { eight, timed } from '../../shared/gantt-chart/gantt-chart-fixtures';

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
  level: 'error',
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
  level: 'error',
};

export const yardReturn: Conflict = {
  kind: 'yard_return',
  message: 'V2 ends the day at P3B at 08:08:30, not in the yard. Add a service back to the yard.',
  service_ids: [201],
  vehicle_ids: ['V2'],
  node_ids: ['P3B'],
  start_s: eight + 510,
  end_s: eight + 510,
  block_ids: [],
  level: 'warning',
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

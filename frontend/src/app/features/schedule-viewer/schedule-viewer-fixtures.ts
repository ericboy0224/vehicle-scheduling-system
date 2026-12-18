import { type Service } from './schedule-viewer-store';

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

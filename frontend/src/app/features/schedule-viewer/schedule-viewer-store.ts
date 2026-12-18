import { computed, inject, Injectable, linkedSignal, resource, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, timer } from 'rxjs';
import {
  ConflictsGateway,
  type VersionedConflicts,
} from '../../data-access/gateways/conflicts-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { serviceListResource } from '../../data-access/stores/service-list';
import { type Service, ServicesGateway } from '../../data-access/gateways/services-gateway';
import { isBlock, isPlatform, isYard, stationIds, stationOf } from '../../domain/track-graph';
import { clock } from '../../shared/clock';

export type { Conflict } from '../../data-access/gateways/conflicts-gateway';
export type { Service, TimedPathNode } from '../../data-access/gateways/services-gateway';

export type View = 'vehicle' | 'station';

export const nowIntervalMs = 30_000;
const tickSteps = [60, 300, 600, 900, 1800, 3600, 7200, 10800, 21600];
const maxTickIntervals = 5;

export interface ChartRange {
  startS: number;
  endS: number;
  ticks: { label: string; left: number }[];
}

export interface Bar {
  service: Service;
  label: string;
  left: number;
  width: number;
}

export interface YardGap {
  key: string;
  label: string;
  left: number;
  width: number;
}

export interface Lane {
  vehicleId: string;
  services: Service[];
  bars: Bar[];
  gaps: YardGap[];
}

export interface StationStop {
  key: string;
  platformId: string;
  arrivalS: number;
  departureS: number;
  stopTimeS: number;
  service: Service;
  ends: string;
}

export interface StationGroup {
  stationId: string;
  stops: StationStop[];
}

export function secondsNow(): number {
  const now = new Date();
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

export function duration(seconds: number): string {
  const rest = seconds % 60;
  const minutes = `${Math.floor(seconds / 60)}m`;
  return rest ? `${minutes} ${String(rest).padStart(2, '0')}s` : minutes;
}

export function ends(service: Service): string {
  return `${service.path[0].node_id} → ${service.path[service.path.length - 1].node_id}`;
}

function vehicleNumber(vehicleId: string): number {
  return Number(vehicleId.slice(1));
}

function byStart(a: Service, b: Service): number {
  return a.start_s - b.start_s || a.service_id - b.service_id;
}

function chartRange(services: Service[]): ChartRange | null {
  if (services.length === 0) {
    return null;
  }
  const first = Math.min(...services.map((service) => service.start_s));
  const last = Math.max(...services.map((service) => service.end_s));
  const step =
    tickSteps.find(
      (candidate) =>
        Math.ceil(last / candidate) - Math.floor(first / candidate) <= maxTickIntervals,
    ) ?? tickSteps[tickSteps.length - 1];
  const startS = Math.floor(first / step) * step;
  const endS = Math.max(Math.ceil(last / step) * step, startS + step);
  const ticks = [];
  for (let time = startS; time <= endS; time += step) {
    ticks.push({ label: clock(time).slice(0, 5), left: ((time - startS) * 100) / (endS - startS) });
  }
  return { startS, endS, ticks };
}

@Injectable()
export class ScheduleViewerStore {
  private readonly gateway = inject(ServicesGateway);
  private readonly events = inject(ScheduleEventsGateway);
  private readonly conflictsGateway = inject(ConflictsGateway);

  readonly services = serviceListResource(this.gateway, this.events);
  readonly shownServices = linkedSignal<Service[] | undefined, Service[] | undefined>({
    source: () => (this.services.hasValue() ? this.services.value() : undefined),
    computation: (services, previous) => services ?? previous?.value,
  });
  readonly serviceList = computed(() => [...(this.shownServices() ?? [])].sort(byStart));

  readonly conflicts = resource({
    params: () => this.shownServices(),
    loader: () => this.conflictsGateway.list(),
  });
  private readonly shownConflicts = linkedSignal<
    VersionedConflicts | null | undefined,
    VersionedConflicts | null
  >({
    source: () =>
      this.conflicts.error()
        ? null
        : this.conflicts.hasValue()
          ? this.conflicts.value()
          : undefined,
    computation: (conflicts, previous) =>
      conflicts === undefined ? (previous?.value ?? null) : conflicts,
  });
  readonly conflictList = computed(() => this.shownConflicts()?.conflicts ?? []);
  readonly conflictServiceIds = computed(() => {
    const shown = this.shownConflicts();
    const conflicts = shown?.version === this.services.version() ? shown.conflicts : [];
    return new Set(conflicts.flatMap((conflict) => conflict.service_ids));
  });

  readonly view = signal<View>('vehicle');
  readonly openServiceIds = signal<ReadonlySet<number>>(new Set());
  readonly now = toSignal(timer(nowIntervalMs, nowIntervalMs).pipe(map(secondsNow)), {
    initialValue: secondsNow(),
  });

  readonly range = computed(() => chartRange(this.serviceList()));
  readonly vehicleCount = computed(() => this.lanes().length);
  readonly scheduleSpan = computed(() => {
    const services = this.serviceList();
    if (services.length === 0) {
      return '—';
    }
    const last = Math.max(...services.map((service) => service.end_s));
    return `${clock(services[0].start_s)} – ${clock(last)}`;
  });

  readonly lanes = computed<Lane[]>(() => {
    const range = this.range();
    if (range === null) {
      return [];
    }
    const span = range.endS - range.startS;
    const position = (fromS: number, toS: number) => ({
      left: ((fromS - range.startS) * 100) / span,
      width: ((toS - fromS) * 100) / span,
    });
    const groups = new Map<string, Service[]>();
    for (const service of this.serviceList()) {
      groups.set(service.vehicle_id, [...(groups.get(service.vehicle_id) ?? []), service]);
    }
    return [...groups]
      .sort(([a], [b]) => vehicleNumber(a) - vehicleNumber(b))
      .map(([vehicleId, services]) => ({
        vehicleId,
        services,
        bars: services.map((service) => ({
          service,
          label: ends(service),
          ...position(service.start_s, service.end_s),
        })),
        gaps: services.slice(1).flatMap((next, index) => {
          const previous = services[index];
          const waitS = next.start_s - previous.end_s;
          const inYard = isYard(previous.path[previous.path.length - 1].node_id);
          return inYard && isYard(next.path[0].node_id) && waitS > 0
            ? [
                {
                  key: `${previous.service_id}-${next.service_id}`,
                  label: `Yard ${duration(waitS)}`,
                  ...position(previous.end_s, next.start_s),
                },
              ]
            : [];
        }),
      }));
  });

  readonly nowOffset = computed(() => {
    const range = this.range();
    const now = this.now();
    if (range === null || now < range.startS || now > range.endS) {
      return null;
    }
    return ((now - range.startS) * 100) / (range.endS - range.startS);
  });
  readonly nowNote = computed(() => {
    const range = this.range();
    const now = this.now();
    if (range === null || this.nowOffset() !== null) {
      return null;
    }
    const place = now < range.startS ? 'before the first service' : 'after the last service';
    return `Now ${clock(now).slice(0, 5)}, ${place}`;
  });

  readonly stationGroups = computed<StationGroup[]>(() => {
    const stops = this.serviceList().flatMap((service) =>
      service.path
        .map((node, index) => ({ node, index }))
        .filter(({ node }) => isPlatform(node.node_id))
        .map(({ node, index }) => ({
          key: `${service.service_id}-${index}`,
          platformId: node.node_id,
          arrivalS: node.arrival_s,
          departureS: node.departure_s,
          stopTimeS: node.stop_time_s ?? 0,
          service,
          ends: ends(service),
        })),
    );
    return stationIds.map((stationId) => ({
      stationId,
      stops: stops
        .filter((stop) => stationOf(stop.platformId) === stationId)
        .sort((a, b) => a.arrivalS - b.arrivalS || a.service.service_id - b.service.service_id),
    }));
  });

  isOpen(serviceId: number): boolean {
    return this.openServiceIds().has(serviceId);
  }

  toggle(serviceId: number): void {
    this.openServiceIds.update((open) => {
      const next = new Set(open);
      if (!next.delete(serviceId)) {
        next.add(serviceId);
      }
      return next;
    });
  }

  reload(): void {
    this.services.reload();
  }

  reloadConflicts(): void {
    this.conflicts.reload();
  }
}

export function nodeKind(nodeId: string): 'yard' | 'platform' | 'block' {
  if (isBlock(nodeId)) {
    return 'block';
  }
  return isPlatform(nodeId) ? 'platform' : 'yard';
}

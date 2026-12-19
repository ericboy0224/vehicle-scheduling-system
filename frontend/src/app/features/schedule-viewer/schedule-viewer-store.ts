import { computed, inject, Injectable, linkedSignal, resource, signal } from '@angular/core';
import {
  ConflictsGateway,
  type VersionedConflicts,
} from '../../data-access/gateways/conflicts-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { serviceListResource } from '../../data-access/stores/service-list';
import { type Service, ServicesGateway } from '../../data-access/gateways/services-gateway';
import { isPlatform, stationIds, stationOf } from '../../domain/track-graph';
import { groupByVehicle } from '../../domain/vehicle';
import { clock } from '../../shared/clock';
import { ends } from '../../shared/gantt-chart/gantt-chart-state';

export type { Conflict } from '../../data-access/gateways/conflicts-gateway';
export type { Service, TimedPathNode } from '../../data-access/gateways/services-gateway';

export type View = 'vehicle' | 'station';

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

function byStart(a: Service, b: Service): number {
  return a.start_s - b.start_s || a.service_id - b.service_id;
}

@Injectable()
export class ScheduleViewerStore {
  private readonly gateway = inject(ServicesGateway);
  private readonly events = inject(ScheduleEventsGateway);
  private readonly conflictsGateway = inject(ConflictsGateway);

  readonly services = serviceListResource(this.gateway, this.events);
  readonly shownServices = this.services.shown;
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
  readonly currentConflicts = computed(() => {
    const shown = this.shownConflicts();
    return shown?.version === this.services.version() ? shown.conflicts : [];
  });

  readonly view = signal<View>('vehicle');
  readonly openServiceIds = signal<ReadonlySet<number>>(new Set());
  readonly selectedServiceId = signal<number | null>(null);
  readonly vehicleGroups = computed(() => groupByVehicle(this.serviceList()));
  readonly vehicleCount = computed(() => this.vehicleGroups().length);
  readonly scheduleSpan = computed(() => {
    const services = this.serviceList();
    if (services.length === 0) {
      return '—';
    }
    const last = Math.max(...services.map((service) => service.end_s));
    return `${clock(services[0].start_s)} – ${clock(last)}`;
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
    const opening = !this.isOpen(serviceId);
    this.openServiceIds.update((open) => {
      const next = new Set(open);
      if (!next.delete(serviceId)) {
        next.add(serviceId);
      }
      return next;
    });
    if (opening) {
      this.selectedServiceId.set(serviceId);
    } else if (this.selectedServiceId() === serviceId) {
      this.selectedServiceId.set(null);
    }
  }

  showInTable(serviceId: number): void {
    if (this.view() === 'vehicle' && !this.isOpen(serviceId)) {
      this.toggle(serviceId);
    }
    this.selectedServiceId.set(serviceId);
  }

  reload(): void {
    this.services.reload();
  }

  reloadConflicts(): void {
    this.conflicts.reload();
  }
}

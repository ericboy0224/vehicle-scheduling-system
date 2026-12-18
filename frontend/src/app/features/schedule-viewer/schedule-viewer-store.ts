import { computed, inject, Injectable, linkedSignal, resource, signal } from '@angular/core';
import {
  ConflictsGateway,
  type VersionedConflicts,
} from '../../data-access/gateways/conflicts-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { serviceListResource } from '../../data-access/stores/service-list';
import { type Service, ServicesGateway } from '../../data-access/gateways/services-gateway';
import { isPlatform, isYard, stationIds, stationOf } from '../../domain/track-graph';
import { clampTime, isInside, type TimeRange } from '../../domain/time-range';
import { groupByVehicle } from '../../domain/vehicle';
import { clock, currentTime, duration, hourMinute } from '../../shared/clock';
import { textWidth } from '../../shared/text-width';

export type { Conflict } from '../../data-access/gateways/conflicts-gateway';
export type { Service, TimedPathNode } from '../../data-access/gateways/services-gateway';

export type View = 'vehicle' | 'station';

export const nowIntervalMs = 30_000;
export const zoomSteps = [30, 15, 5] as const;
export type ZoomStep = (typeof zoomSteps)[number];
export const scaleFloor = 6;
export const pxPerMinute: Record<ZoomStep, number> = { 30: scaleFloor, 15: 12, 5: 30 };
export const followShare = 0.25;
const rangeStepS = 1800;
export const barFont = "500 11.5px 'Roboto Mono', monospace";
export const barPaddingPx = 6;
export const conflictBorderPx = 2;
export const gapFont = "10.5px 'Roboto Mono', monospace";
export const gapPaddingPx = 5;
export const gapBorderPx = 1;
const overviewLabelSteps = [3600, 7200, 10800, 21600];
const maxOverviewLabels = 8;

export interface ChartScale {
  pxPerS: number;
  width: number;
  tickWidth: number;
  ticks: { label: string; left: number; hour: boolean }[];
}

export interface Bar {
  service: Service;
  label: string;
  left: number;
  width: number;
}

export interface YardGap {
  key: string;
  waitS: number;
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

export interface OverviewBar {
  key: number;
  row: number;
  left: number;
  width: number;
  conflict: boolean;
}

function fits(text: string, font: string, sidePx: number, widthPx: number): boolean {
  return textWidth(text, font) + 2 * sidePx <= widthPx;
}

export function barLabel(service: Service, widthPx: number): string {
  const id = `#${service.service_id}`;
  return (
    [`${id} ${ends(service)}`, id].find((text) => fits(text, barFont, barPaddingPx, widthPx)) ?? ''
  );
}

export function gapLabel(waitS: number, widthPx: number): string {
  const minutes = Math.floor(waitS / 60);
  const texts = [`Yard ${duration(waitS)}`, ...(minutes > 0 ? [`${minutes}m`] : [])];
  return texts.find((text) => fits(text, gapFont, gapPaddingPx + gapBorderPx, widthPx)) ?? '';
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

export function ends(service: Service): string {
  return `${service.path[0].node_id} → ${service.path[service.path.length - 1].node_id}`;
}

function byStart(a: Service, b: Service): number {
  return a.start_s - b.start_s || a.service_id - b.service_id;
}

function chartRange(services: Service[]): TimeRange | null {
  if (services.length === 0) {
    return null;
  }
  const first = Math.min(...services.map((service) => service.start_s));
  const last = Math.max(...services.map((service) => service.end_s));
  const startS = Math.floor(first / rangeStepS) * rangeStepS;
  return { startS, endS: Math.max(Math.ceil(last / rangeStepS) * rangeStepS, startS + rangeStepS) };
}

function chartScale(range: TimeRange, zoom: ZoomStep): ChartScale {
  const pxPerS = pxPerMinute[zoom] / 60;
  const stepS = zoom * 60;
  const ticks = [];
  for (let time = range.startS + stepS; time < range.endS; time += stepS) {
    ticks.push({
      label: hourMinute(time),
      left: (time - range.startS) * pxPerS,
      hour: time % 3600 === 0,
    });
  }
  return { pxPerS, width: (range.endS - range.startS) * pxPerS, tickWidth: stepS * pxPerS, ticks };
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
  private readonly currentConflicts = computed(() => {
    const shown = this.shownConflicts();
    return shown?.version === this.services.version() ? shown.conflicts : [];
  });
  readonly conflictServiceIds = computed(
    () => new Set(this.currentConflicts().flatMap((conflict) => conflict.service_ids)),
  );

  readonly view = signal<View>('vehicle');
  readonly openServiceIds = signal<ReadonlySet<number>>(new Set());
  readonly now = currentTime(nowIntervalMs);

  readonly range = computed(() => chartRange(this.serviceList()));
  readonly zoom = signal<ZoomStep>(zoomSteps[0]);
  readonly scale = computed(() => {
    const range = this.range();
    return range === null ? null : chartScale(range, this.zoom());
  });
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
    const scale = this.scale();
    if (range === null || scale === null) {
      return [];
    }
    const position = (fromS: number, toS: number) => ({
      left: (fromS - range.startS) * scale.pxPerS,
      width: (toS - fromS) * scale.pxPerS,
    });
    return groupByVehicle(this.serviceList()).map(([vehicleId, services]) => ({
      vehicleId,
      services,
      bars: services.map((service) => {
        const place = position(service.start_s, service.end_s);
        return { service, label: barLabel(service, place.width), ...place };
      }),
      gaps: services.slice(1).flatMap((next, index) => {
        const previous = services[index];
        const waitS = next.start_s - previous.end_s;
        const inYard = isYard(previous.path[previous.path.length - 1].node_id);
        if (!inYard || !isYard(next.path[0].node_id) || waitS <= 0) {
          return [];
        }
        const place = position(previous.end_s, next.start_s);
        return [
          {
            key: `${previous.service_id}-${next.service_id}`,
            waitS,
            label: gapLabel(waitS, place.width),
            ...place,
          },
        ];
      }),
    }));
  });

  readonly nowLeft = computed(() => {
    const range = this.range();
    const scale = this.scale();
    const now = this.now();
    return range === null || scale === null || !isInside(range, now)
      ? null
      : (now - range.startS) * scale.pxPerS;
  });
  readonly nowNote = computed(() => {
    const range = this.range();
    const now = this.now();
    if (range === null || isInside(range, now)) {
      return null;
    }
    const place = now < range.startS ? 'before the first service' : 'after the last service';
    return `Now ${hourMinute(now)} is ${place}.`;
  });

  readonly following = signal(true);
  readonly viewWidth = signal(0);
  readonly viewStartS = linkedSignal<TimeRange | null, number>({
    source: () => this.range(),
    computation: (range, previous) =>
      previous !== undefined && !Number.isNaN(previous.value)
        ? previous.value
        : (range?.startS ?? Number.NaN),
  });
  readonly isFollowing = computed(() => this.following() && this.nowLeft() !== null);
  readonly scrollLeft = computed(() => {
    const range = this.range();
    const scale = this.scale();
    if (range === null || scale === null) {
      return 0;
    }
    const nowLeft = this.nowLeft();
    const viewWidth = this.viewWidth();
    const wanted =
      this.isFollowing() && nowLeft !== null
        ? nowLeft - followShare * viewWidth
        : (this.viewStartS() - range.startS) * scale.pxPerS;
    return Math.round(Math.min(Math.max(wanted, 0), Math.max(scale.width - viewWidth, 0)));
  });
  readonly nowSide = computed(() => {
    const nowLeft = this.nowLeft();
    if (nowLeft === null) {
      return null;
    }
    const left = this.scrollLeft();
    return nowLeft < left ? 'before' : nowLeft > left + this.viewWidth() ? 'after' : 'inside';
  });

  readonly overviewWindow = computed(() => {
    const scale = this.scale();
    if (scale === null || scale.width === 0) {
      return { left: 0, width: 100 };
    }
    return {
      left: (this.scrollLeft() * 100) / scale.width,
      width: Math.min((this.viewWidth() * 100) / scale.width, 100),
    };
  });
  readonly overviewBars = computed<OverviewBar[]>(() => {
    const range = this.range();
    if (range === null) {
      return [];
    }
    const span = range.endS - range.startS;
    const marked = this.conflictServiceIds();
    return this.lanes().flatMap((lane, row) =>
      lane.services.map((service) => ({
        key: service.service_id,
        row,
        left: ((service.start_s - range.startS) * 100) / span,
        width: ((service.end_s - service.start_s) * 100) / span,
        conflict: marked.has(service.service_id),
      })),
    );
  });
  readonly overviewConflicts = computed(() => {
    const range = this.range();
    if (range === null) {
      return [];
    }
    const span = range.endS - range.startS;
    const starts = new Set(
      this.currentConflicts().map((conflict) => clampTime(range, conflict.start_s)),
    );
    return [...starts].map((startS) => ((startS - range.startS) * 100) / span);
  });
  readonly overviewNow = computed(() => {
    const range = this.range();
    const now = this.now();
    return range === null || !isInside(range, now)
      ? null
      : ((now - range.startS) * 100) / (range.endS - range.startS);
  });
  readonly overviewLabels = computed(() => {
    const range = this.range();
    if (range === null) {
      return [];
    }
    const span = range.endS - range.startS;
    const step =
      overviewLabelSteps.find((candidate) => span / candidate <= maxOverviewLabels) ??
      overviewLabelSteps[overviewLabelSteps.length - 1];
    const labels = [];
    for (let time = Math.ceil(range.startS / step) * step; time <= range.endS; time += step) {
      labels.push({
        label: hourMinute(time).slice(0, 2),
        left: ((time - range.startS) * 100) / span,
      });
    }
    return labels;
  });

  setZoom(zoom: ZoomStep): void {
    const range = this.range();
    const scale = this.scale();
    if (range !== null && scale !== null && !this.isFollowing()) {
      const centerS = range.startS + (this.scrollLeft() + this.viewWidth() / 2) / scale.pxPerS;
      const nextPxPerS = pxPerMinute[zoom] / 60;
      this.viewStartS.set(centerS - this.viewWidth() / 2 / nextPxPerS);
    }
    this.zoom.set(zoom);
  }

  scrolled(left: number): void {
    const range = this.range();
    const scale = this.scale();
    if (range === null || scale === null) {
      return;
    }
    if (this.isFollowing() && Math.abs(left - this.scrollLeft()) <= 1) {
      return;
    }
    this.viewStartS.set(range.startS + left / scale.pxPerS);
    this.following.set(false);
  }

  showWindowAt(share: number): void {
    const range = this.range();
    if (range === null) {
      return;
    }
    this.viewStartS.set(range.startS + share * (range.endS - range.startS));
    this.following.set(false);
  }

  followNow(): void {
    this.following.set(true);
  }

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

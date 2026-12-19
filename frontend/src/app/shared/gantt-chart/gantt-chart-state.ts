import { computed, linkedSignal, type Signal, signal } from '@angular/core';
import { clampTime, isInside, type TimeRange } from '../../domain/time-range';
import { isYard } from '../../domain/track-graph';
import { groupByVehicle } from '../../domain/vehicle';
import { currentTime, duration, hourMinute } from '../clock';
import { textWidth } from '../text-width';

export interface ChartService {
  readonly service_id: number | null;
  readonly vehicle_id: string;
  readonly start_s: number;
  readonly end_s: number;
  readonly path: readonly { readonly node_id: string }[];
}

export interface ChartConflict {
  readonly service_ids: readonly (number | null)[];
  readonly vehicle_ids: readonly string[];
  readonly start_s: number;
  readonly end_s: number;
}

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

export interface Bar<T extends ChartService> {
  key: string;
  service: T;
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

export interface Lane<T extends ChartService> {
  vehicleId: string;
  services: T[];
  bars: Bar<T>[];
  gaps: YardGap[];
}

export interface OverviewBar {
  key: string;
  row: number;
  left: number;
  width: number;
  conflict: boolean;
}

function fits(text: string, font: string, sidePx: number, widthPx: number): boolean {
  return textWidth(text, font) + 2 * sidePx <= widthPx;
}

export function ends(service: ChartService): string {
  return `${service.path[0].node_id} → ${service.path[service.path.length - 1].node_id}`;
}

export function barKey(service: ChartService): string {
  return service.service_id === null
    ? `${service.vehicle_id}@${service.start_s}`
    : String(service.service_id);
}

function kindWord(service: ChartService): string {
  if (isYard(service.path[0].node_id)) {
    return 'Yard →';
  }
  return isYard(service.path[service.path.length - 1].node_id) ? '→ Yard' : 'Loop';
}

export function barLabel(service: ChartService, widthPx: number): string {
  const texts =
    service.service_id === null
      ? [`${ends(service)} ${hourMinute(service.start_s)}`, ends(service), kindWord(service)]
      : [`#${service.service_id} ${ends(service)}`, `#${service.service_id}`];
  return texts.find((text) => fits(text, barFont, barPaddingPx, widthPx)) ?? '';
}

export function gapLabel(waitS: number, widthPx: number): string {
  const minutes = Math.floor(waitS / 60);
  const texts = [`Yard ${duration(waitS)}`, ...(minutes > 0 ? [`${minutes}m`] : [])];
  return texts.find((text) => fits(text, gapFont, gapPaddingPx + gapBorderPx, widthPx)) ?? '';
}

export function hasConflict(service: ChartService, conflict: ChartConflict): boolean {
  return service.service_id === null
    ? conflict.vehicle_ids.includes(service.vehicle_id) &&
        service.start_s <= conflict.end_s &&
        conflict.start_s <= service.end_s
    : conflict.service_ids.includes(service.service_id);
}

function byStart(a: ChartService, b: ChartService): number {
  return a.start_s - b.start_s || (a.service_id ?? 0) - (b.service_id ?? 0);
}

function chartRange(services: readonly ChartService[]): TimeRange | null {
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

export class GanttChartState<T extends ChartService> {
  readonly now = currentTime(nowIntervalMs);
  readonly sorted = computed(() => [...this.services()].sort(byStart));
  readonly range = computed(() => chartRange(this.sorted()));
  readonly zoom = signal<ZoomStep>(zoomSteps[0]);
  readonly scale = computed(() => {
    const range = this.range();
    return range === null ? null : chartScale(range, this.zoom());
  });
  readonly conflictKeys = computed(() => {
    const conflicts = this.conflicts();
    return new Set(
      this.sorted()
        .filter((service) => conflicts.some((conflict) => hasConflict(service, conflict)))
        .map(barKey),
    );
  });

  readonly lanes = computed<Lane<T>[]>(() => {
    const range = this.range();
    const scale = this.scale();
    if (range === null || scale === null) {
      return [];
    }
    const position = (fromS: number, toS: number) => ({
      left: (fromS - range.startS) * scale.pxPerS,
      width: (toS - fromS) * scale.pxPerS,
    });
    return groupByVehicle(this.sorted()).map(([vehicleId, services]) => ({
      vehicleId,
      services,
      bars: services.map((service) => {
        const place = position(service.start_s, service.end_s);
        return { key: barKey(service), service, label: barLabel(service, place.width), ...place };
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
            key: `${barKey(previous)}-${barKey(next)}`,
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

  readonly following = linkedSignal(() => this.followAtStart());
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
    const marked = this.conflictKeys();
    return this.lanes().flatMap((lane, row) =>
      lane.bars.map((bar) => ({
        key: bar.key,
        row,
        left: ((bar.service.start_s - range.startS) * 100) / span,
        width: ((bar.service.end_s - bar.service.start_s) * 100) / span,
        conflict: marked.has(bar.key),
      })),
    );
  });
  readonly overviewConflicts = computed(() => {
    const range = this.range();
    if (range === null) {
      return [];
    }
    const span = range.endS - range.startS;
    const starts = new Set(this.conflicts().map((conflict) => clampTime(range, conflict.start_s)));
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

  constructor(
    private readonly services: Signal<readonly T[]>,
    private readonly conflicts: Signal<readonly ChartConflict[]>,
    private readonly followAtStart: Signal<boolean>,
  ) {}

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
}

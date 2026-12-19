import { computed, linkedSignal, type Signal, signal } from '@angular/core';
import { clampTime, isInside, type TimeRange } from '../../domain/time-range';
import { isBlock, isYard, nodeKind } from '../../domain/track-graph';
import { groupByVehicle } from '../../domain/vehicle';
import { clock, currentTime, duration, hourMinute } from '../clock';
import { type ConflictLevel, levelByKey } from '../conflict-list/conflict-list';
import { textWidth } from '../text-width';

export interface ChartPathNode {
  readonly node_id: string;
  readonly arrival_s: number;
  readonly departure_s: number;
  readonly stop_time_s: number | null;
}

export interface ChartService {
  readonly service_id: number | null;
  readonly vehicle_id: string;
  readonly start_s: number;
  readonly end_s: number;
  readonly path: readonly ChartPathNode[];
}

export interface ChartConflict {
  readonly kind: string;
  readonly message: string;
  readonly level: string;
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
export const minReadablePx = 12;
export const minHitPx = 24;
export const outsideFont = "500 11px 'Roboto Mono', monospace";
export const outsidePaddingPx = 4;
export const outsideBorderPx = 1;
export const outsideMarginPx = 3;
export const minBarSpacePx = 2;
export const minFillPx = 3;
export const zoomFillShare = 0.8;
const overviewLabelSteps = [3600, 7200, 10800, 21600];
const maxOverviewLabels = 8;

export interface ChartScale {
  pxPerS: number;
  width: number;
  tickWidth: number;
  ticks: { label: string; left: number; hour: boolean }[];
}

export interface OutsideLabel {
  text: string;
  left: number;
  width: number;
}

export interface Bar<T extends ChartService> {
  key: string;
  service: T;
  label: string;
  left: number;
  width: number;
  hitLeft: number;
  hitWidth: number;
  outside: OutsideLabel | null;
  readable: boolean;
  yard: boolean;
}

export interface YardGap {
  key: string;
  waitS: number;
  label: string;
  left: number;
  width: number;
  insetLeft: number;
  insetRight: number;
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
  level: ConflictLevel | null;
}

export interface OverviewConflict {
  left: number;
  level: ConflictLevel;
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

function barTexts(service: ChartService): string[] {
  return service.service_id === null
    ? [`${ends(service)} ${hourMinute(service.start_s)}`, ends(service), kindWord(service)]
    : [`#${service.service_id} ${ends(service)}`, `#${service.service_id}`];
}

export function serviceKind(service: ChartService): string {
  const first = service.path[0].node_id;
  const last = service.path[service.path.length - 1].node_id;
  if (isYard(first)) {
    return 'Yard service out';
  }
  if (isYard(last)) {
    return 'Yard service in';
  }
  return first === last ? 'Loop' : 'Service';
}

export interface CardStop {
  nodeId: string;
  kind: string;
  times: string;
  stopTime: string;
  via: string[];
}

export function cardStops(path: readonly ChartPathNode[]): CardStop[] {
  const stops: CardStop[] = [];
  let via: string[] = [];
  path.forEach((node, index) => {
    if (isBlock(node.node_id)) {
      via.push(node.node_id);
      return;
    }
    const stay = node.stop_time_s ?? 0;
    const arrivalOnly = index === path.length - 1 && stay === 0;
    stops.push({
      nodeId: node.node_id,
      kind: nodeKind(node.node_id),
      times:
        index === 0
          ? `dep ${clock(node.departure_s)}`
          : arrivalOnly
            ? `arr ${clock(node.arrival_s)}`
            : `${clock(node.arrival_s)} – ${clock(node.departure_s)}`,
      stopTime: index === 0 || arrivalOnly ? '' : `${stay} s`,
      via,
    });
    via = [];
  });
  return stops;
}

export function barLabel(service: ChartService, widthPx: number): string {
  return barTexts(service).find((text) => fits(text, barFont, barPaddingPx, widthPx)) ?? '';
}

export function shortLabel(service: ChartService): string {
  return barTexts(service).at(-1) ?? '';
}

export function isReadable(bar: { width: number; label: string; outside: OutsideLabel | null }) {
  return bar.width >= minReadablePx && (bar.label !== '' || bar.outside !== null);
}

export function hitArea(left: number, width: number, freeBefore: number, freeAfter: number) {
  const need = Math.max(minHitPx - width, 0);
  const afterFirst = freeAfter >= freeBefore;
  const first = Math.min(need, afterFirst ? freeAfter : freeBefore);
  const second = Math.min(need - first, afterFirst ? freeBefore : freeAfter);
  const before = afterFirst ? second : first;
  return { hitLeft: left - before, hitWidth: width + first + second };
}

export function gapLabel(waitS: number, widthPx: number): string {
  const minutes = Math.floor(waitS / 60);
  const texts = [
    `Yard ${duration(waitS)}`,
    ...(minutes > 0 ? [`Yard ${minutes}m`, `${minutes}m`] : []),
  ];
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

function outsideWidth(text: string): number {
  return textWidth(text, outsideFont) + 2 * (outsidePaddingPx + outsideBorderPx);
}

interface Place {
  left: number;
  width: number;
}

interface FreeSpace {
  left: number;
  right: number;
  insetLeft: number;
  insetRight: number;
}

export function spacedPlaces(places: readonly Place[], trackWidth: number): Place[] {
  const drawn = places.map((place) => ({ ...place }));
  drawn.slice(1).forEach((next, index) => {
    const previous = drawn[index];
    const space = next.left - previous.left - previous.width;
    if (space < 0 || space >= minBarSpacePx) {
      return;
    }
    const need = minBarSpacePx - space;
    if (previous.width < next.width) {
      const before = index === 0 ? 0 : drawn[index - 1].left + drawn[index - 1].width;
      const room = Math.max(previous.left - before - (index === 0 ? 0 : minBarSpacePx), 0);
      const shift = Math.min(Math.max(minFillPx - (previous.width - need), 0), room);
      previous.left -= shift;
      previous.width += shift - need;
    } else {
      const after = drawn[index + 2]?.left ?? trackWidth;
      const end = next.left + next.width;
      const room = Math.max(after - end - (index + 2 < drawn.length ? minBarSpacePx : 0), 0);
      const shift = Math.min(Math.max(minFillPx - (next.width - need), 0), room);
      next.left += need;
      next.width += shift - need;
    }
  });
  return drawn;
}

function placePill(space: FreeSpace, width: number, side: 'start' | 'end'): number | null {
  const room = space.right - space.left - space.insetLeft - space.insetRight;
  if (room < width + 2 * outsideMarginPx) {
    return null;
  }
  if (side === 'start') {
    const left = space.left + space.insetLeft + outsideMarginPx;
    space.insetLeft += width + outsideMarginPx;
    return left;
  }
  space.insetRight += width + outsideMarginPx;
  return space.right - space.insetRight;
}

function buildLane<T extends ChartService>(
  vehicleId: string,
  services: T[],
  range: TimeRange,
  trackWidth: number,
  pxPerS: number,
): Lane<T> {
  const places = spacedPlaces(
    services.map((service) => ({
      left: (service.start_s - range.startS) * pxPerS,
      width: (service.end_s - service.start_s) * pxPerS,
    })),
    trackWidth,
  );
  const spaces: FreeSpace[] = [...places, null].map((place, index) => ({
    left: index === 0 ? 0 : places[index - 1].left + places[index - 1].width,
    right: place?.left ?? trackWidth,
    insetLeft: 0,
    insetRight: 0,
  }));
  const labels = services.map((service, index) => barLabel(service, places[index].width));
  const outsides = services.map((service, index): OutsideLabel | null => {
    if (labels[index] !== '') {
      return null;
    }
    const text = shortLabel(service);
    const width = outsideWidth(text);
    const left =
      placePill(spaces[index], width, 'end') ?? placePill(spaces[index + 1], width, 'start');
    return left === null ? null : { text, width, left };
  });
  const gaps = services.slice(1).flatMap((next, index): YardGap[] => {
    const previous = services[index];
    const space = spaces[index + 1];
    const waitS = next.start_s - previous.end_s;
    const inYard = isYard(previous.path[previous.path.length - 1].node_id);
    if (!inYard || !isYard(next.path[0].node_id) || waitS <= 0 || space.right <= space.left) {
      return [];
    }
    const width = space.right - space.left;
    return [
      {
        key: `${barKey(previous)}-${barKey(next)}`,
        waitS,
        label: gapLabel(waitS, width - space.insetLeft - space.insetRight),
        left: space.left,
        width,
        insetLeft: space.insetLeft,
        insetRight: space.insetRight,
      },
    ];
  });
  const bars = services.map((service, index): Bar<T> => {
    const place = places[index];
    const end = place.left + place.width;
    const before = spaces[index];
    const after = spaces[index + 1];
    const freeBefore = Math.max(index === 0 ? place.left : (place.left - before.left) / 2, 0);
    const freeAfter = Math.max(
      index === services.length - 1 ? trackWidth - end : (after.right - end) / 2,
      0,
    );
    const bar = { label: labels[index], ...place, outside: outsides[index] };
    return {
      key: barKey(service),
      service,
      ...bar,
      ...hitArea(place.left, place.width, freeBefore, freeAfter),
      readable: isReadable(bar),
      yard: kindWord(service) !== 'Loop',
    };
  });
  return { vehicleId, services, bars, gaps };
}

export function buildLanes<T extends ChartService>(
  sorted: readonly T[],
  range: TimeRange,
  zoom: ZoomStep,
): Lane<T>[] {
  const pxPerS = pxPerMinute[zoom] / 60;
  const trackWidth = (range.endS - range.startS) * pxPerS;
  return groupByVehicle(sorted).map(([vehicleId, services]) =>
    buildLane(vehicleId, services, range, trackWidth, pxPerS),
  );
}

interface ChartView {
  zoom: ZoomStep;
  startS: number;
  following: boolean;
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
  readonly conflictLevels = computed(() => {
    const services = this.sorted();
    return levelByKey(this.conflicts(), (conflict) =>
      services.filter((service) => hasConflict(service, conflict)).map(barKey),
    );
  });

  readonly lanes = computed<Lane<T>[]>(() => {
    const range = this.range();
    return range === null ? [] : buildLanes(this.sorted(), range, this.zoom());
  });

  readonly barMap = computed(
    () => new Map(this.lanes().flatMap((lane) => lane.bars.map((bar) => [bar.key, bar] as const))),
  );
  readonly selectedKey = signal<string | null>(null);
  readonly cardOpen = signal(false);
  readonly focusKey = signal<string | null>(null);
  readonly selectedBar = computed(() => {
    const key = this.selectedKey();
    return key === null ? null : (this.barMap().get(key) ?? null);
  });
  readonly selectedLane = computed(() => {
    const key = this.selectedKey();
    return this.lanes().findIndex((lane) => lane.bars.some((bar) => bar.key === key));
  });
  readonly cardConflicts = computed(() => {
    const bar = this.selectedBar();
    return bar === null
      ? []
      : this.conflicts().filter((conflict) => hasConflict(bar.service, conflict));
  });
  readonly tabKey = computed(() => {
    const bars = this.barMap();
    const kept = [this.focusKey(), this.selectedKey()].find((key) => key !== null && bars.has(key));
    if (kept) {
      return kept;
    }
    const start = this.scrollLeft();
    const end = start + this.viewWidth();
    const visible = [...bars.values()]
      .filter((bar) => bar.left + bar.width > start && bar.left < end)
      .sort((a, b) => a.left - b.left);
    return (visible[0] ?? this.lanes()[0]?.bars[0])?.key ?? null;
  });
  private readonly back = signal<ChartView | null>(null);
  readonly zoomedFor = computed(() =>
    this.back() !== null && this.cardOpen() ? this.selectedBar() : null,
  );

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
    const levels = this.conflictLevels();
    return this.lanes().flatMap((lane, row) =>
      lane.bars.map((bar) => ({
        key: bar.key,
        row,
        left: ((bar.service.start_s - range.startS) * 100) / span,
        width: ((bar.service.end_s - bar.service.start_s) * 100) / span,
        level: levels.get(bar.key) ?? null,
      })),
    );
  });
  readonly overviewConflicts = computed<OverviewConflict[]>(() => {
    const range = this.range();
    if (range === null) {
      return [];
    }
    const span = range.endS - range.startS;
    const starts = levelByKey(this.conflicts(), (conflict) => [clampTime(range, conflict.start_s)]);
    return [...starts].map(([startS, level]) => ({
      left: ((startS - range.startS) * 100) / span,
      level,
    }));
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
    this.back.set(null);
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
    const moved = Math.abs(left - this.scrollLeft()) > 1;
    if (moved) {
      this.back.set(null);
    }
    if (this.isFollowing() && !moved) {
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
    this.back.set(null);
    this.viewStartS.set(range.startS + share * (range.endS - range.startS));
    this.following.set(false);
  }

  followNow(): void {
    this.back.set(null);
    this.following.set(true);
  }

  showEdge(edge: 'start' | 'end'): void {
    const range = this.range();
    const scale = this.scale();
    if (range === null || scale === null) {
      return;
    }
    this.back.set(null);
    this.viewStartS.set(
      edge === 'start' ? range.startS : range.endS - this.viewWidth() / scale.pxPerS,
    );
    this.following.set(false);
  }

  readableZoom(key: string): ZoomStep | null {
    const range = this.range();
    const current = this.zoom();
    if (range === null || this.barMap().get(key)?.readable !== false) {
      return null;
    }
    const finer = zoomSteps.slice(zoomSteps.indexOf(current) + 1);
    const vehicleId = this.barMap().get(key)?.service.vehicle_id;
    const lane = this.sorted().filter((service) => service.vehicle_id === vehicleId);
    const readable = finer.find((zoom) =>
      buildLanes(lane, range, zoom)[0]?.bars.some((bar) => bar.key === key && bar.readable),
    );
    return readable ?? finer.at(-1) ?? null;
  }

  select(key: string): void {
    if (this.cardOpen() && this.selectedKey() === key) {
      this.close();
      return;
    }
    this.selectedKey.set(key);
    this.focusKey.set(key);
    this.cardOpen.set(true);
    const zoom = this.readableZoom(key);
    if (zoom !== null) {
      if (this.back() === null) {
        this.back.set(this.view());
      }
      this.center(key, zoom);
    }
  }

  close(): void {
    const back = this.back();
    this.back.set(null);
    this.cardOpen.set(false);
    this.selectedKey.set(null);
    if (back !== null) {
      this.zoom.set(back.zoom);
      this.viewStartS.set(back.startS);
      this.following.set(back.following);
    }
  }

  hideCard(): void {
    this.back.set(null);
    this.cardOpen.set(false);
  }

  reveal(key: string | null): void {
    this.back.set(null);
    this.cardOpen.set(false);
    this.focusKey.set(null);
    this.selectedKey.set(key);
    if (key !== null && this.barMap().has(key)) {
      this.center(key, this.readableZoom(key) ?? this.zoom());
    }
  }

  zoomToService(key: string): void {
    const service = this.barMap().get(key)?.service;
    if (service === undefined) {
      return;
    }
    const lengthS = service.end_s - service.start_s;
    const zoom =
      [...zoomSteps]
        .reverse()
        .find((step) => (lengthS * pxPerMinute[step]) / 60 <= zoomFillShare * this.viewWidth()) ??
      zoomSteps[0];
    this.back.set(null);
    this.center(key, zoom);
  }

  neighbor(key: string, direction: -1 | 1): string | null {
    for (const lane of this.lanes()) {
      const index = lane.bars.findIndex((bar) => bar.key === key);
      if (index >= 0) {
        return lane.bars[index + direction]?.key ?? null;
      }
    }
    return null;
  }

  move(key: string, direction: -1 | 1): string | null {
    const next = this.neighbor(key, direction);
    if (next === null) {
      return null;
    }
    if (this.cardOpen()) {
      this.select(next);
    } else {
      this.focusKey.set(next);
    }
    return next;
  }

  private view(): ChartView {
    const range = this.range();
    const scale = this.scale();
    const startS =
      range === null || scale === null
        ? Number.NaN
        : range.startS + this.scrollLeft() / scale.pxPerS;
    return { zoom: this.zoom(), startS, following: this.isFollowing() };
  }

  private center(key: string, zoom: ZoomStep): void {
    const service = this.barMap().get(key)?.service;
    if (service === undefined) {
      return;
    }
    const middleS = (service.start_s + service.end_s) / 2;
    this.zoom.set(zoom);
    this.viewStartS.set(middleS - this.viewWidth() / 2 / (pxPerMinute[zoom] / 60));
    this.following.set(false);
  }
}

import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  type OnChanges,
  output,
  signal,
  type SimpleChanges,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { Overlay } from '@angular/cdk/overlay';
import { MatButton } from '@angular/material/button';
import { MatBottomSheet, type MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { isNarrowScreen, prefersReducedMotion } from '../motion';
import { BarCard, type CardAction } from './bar-card';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { clock, duration, hourMinute } from '../clock';
import { textWidth } from '../text-width';
import {
  type Bar,
  barFont,
  barLabel,
  barPaddingPx,
  type ChartConflict,
  type ChartService,
  conflictBorderPx,
  ends,
  gapBorderPx,
  gapFont,
  gapLabel,
  gapPaddingPx,
  GanttChartState,
  outsideBorderPx,
  outsideFont,
  outsidePaddingPx,
  zoomSteps,
} from './gantt-chart-state';
import { OverviewStrip } from './overview-strip';

const tickEdgePx = 20;
const tickFont = "11px 'Roboto Mono', monospace";
const nowTagFont = '11px Roboto, sans-serif';
const nowTagPaddingPx = 7;
const nowTagGapPx = 4;
const cardWidthPx = 372;
const cardGapPx = 10;
const cardRoomPx = 360;
const arrowEdgePx = 18;
export const zoomMotionMs = 250;
const sheetDragPx = 60;
const zoomAction: CardAction = { name: 'zoom', label: 'Zoom to service' };

export interface CardActionEvent {
  name: string;
  serviceId: number | null;
}

interface CardAnchor {
  top: number;
  above: boolean;
}

export interface Cut {
  before: number;
  after: number;
  visible: number;
}

@Component({
  host: {
    '(window:resize)': 'measure()',
    '(document:pointerdown)': 'closeOutside($event)',
    '(keydown.escape)': 'closeOnEscape($event)',
    '[style.--bar-font]': 'barFont',
    '[style.--conflict-border.px]': 'conflictBorderPx',
    '[style.--gap-font]': 'gapFont',
    '[style.--gap-border.px]': 'gapBorderPx',
    '[style.--outside-font]': 'outsideFont',
    '[style.--outside-padding.px]': 'outsidePaddingPx',
    '[style.--outside-border.px]': 'outsideBorderPx',
    '[style.--tick-font]': 'tickFont',
    '[style.--now-tag-font]': 'nowTagFont',
    '[style.--now-tag-padding.px]': 'nowTagPaddingPx',
  },
  imports: [BarCard, MatButton, MatButtonToggle, MatButtonToggleGroup, MatTooltip, OverviewStrip],
  selector: 'app-gantt-chart',
  styleUrl: './gantt-chart.css',
  templateUrl: './gantt-chart.html',
})
export class GanttChart implements OnChanges {
  readonly services = input.required<readonly ChartService[]>();
  readonly conflicts = input<readonly ChartConflict[]>([]);
  readonly heading = input.required<string>();
  readonly followAtStart = input(true);
  readonly selectedServiceId = input<number | null>(null);
  readonly cardActions = input<readonly CardAction[]>([]);
  readonly conflictTitles = input<Readonly<Record<string, string>>>({});
  readonly barSelect = output<number | null>();
  readonly cardAction = output<CardActionEvent>();

  protected readonly chart = new GanttChartState(this.services, this.conflicts, this.followAtStart);
  protected readonly zoomSteps = zoomSteps;
  protected readonly barLabel = barLabel;
  protected readonly gapLabel = gapLabel;
  protected readonly barFont = barFont;
  protected readonly gapFont = gapFont;
  protected readonly barPaddingPx = barPaddingPx;
  protected readonly conflictBorderPx = conflictBorderPx;
  protected readonly gapPaddingPx = gapPaddingPx;
  protected readonly gapBorderPx = gapBorderPx;
  protected readonly outsideFont = outsideFont;
  protected readonly outsidePaddingPx = outsidePaddingPx;
  protected readonly outsideBorderPx = outsideBorderPx;
  protected readonly tickFont = tickFont;
  protected readonly nowTagFont = nowTagFont;
  protected readonly nowTagPaddingPx = nowTagPaddingPx;
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly corner = viewChild.required<ElementRef<HTMLElement>>('corner');
  private readonly sheetTemplate = viewChild.required<TemplateRef<unknown>>('sheet');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly overlay = inject(Overlay);
  private sheetRef: MatBottomSheetRef | null = null;
  private sheetDragY: number | null = null;
  private readonly labelWidth = signal(0);
  private readonly anchor = signal<CardAnchor | null>(null);
  protected readonly sheetMode = signal(false);

  protected readonly actions = computed(() => [...this.cardActions(), zoomAction]);
  protected readonly cardConflicts = computed(() =>
    this.chart.cardConflicts().map((conflict) => ({
      title: this.conflictTitles()[conflict.kind] ?? conflict.kind,
      message: conflict.message,
      level: conflict.level,
    })),
  );
  protected readonly cardPlace = computed(() => {
    const bar = this.chart.selectedBar();
    const anchor = this.anchor();
    if (bar === null || anchor === null || !this.chart.cardOpen() || this.sheetMode()) {
      return null;
    }
    const scroller = this.scroller().nativeElement;
    const hostWidth = scroller.offsetLeft + this.labelWidth() + this.chart.viewWidth();
    const center =
      scroller.offsetLeft + this.labelWidth() + bar.left + bar.width / 2 - this.chart.scrollLeft();
    const left = Math.max(Math.min(center - cardWidthPx / 2, hostWidth - cardWidthPx), 0);
    const arrow = Math.min(Math.max(center - left, arrowEdgePx), cardWidthPx - arrowEdgePx);
    return { left, top: anchor.top, above: anchor.above, arrow };
  });

  protected readonly nowTransform = computed(() => `translateX(${this.chart.nowLeft()}px)`);
  protected readonly nowLabel = computed(() => `Now ${hourMinute(this.chart.now())}`);
  protected readonly nowButton = computed(() => {
    if (this.chart.isFollowing()) {
      return 'Following now';
    }
    switch (this.chart.nowSide()) {
      case null:
        return 'Now';
      case 'before':
        return `◀ ${this.nowLabel()}`;
      case 'after':
        return `${this.nowLabel()} ▶`;
      default:
        return this.nowLabel();
    }
  });
  protected readonly status = computed(() => {
    const zoomed = this.chart.zoomedFor();
    if (zoomed !== null) {
      const id = zoomed.service.service_id;
      return `Zoomed to show ${id === null ? 'the service' : '#' + id}. Press Escape to go back.`;
    }
    return this.chart.isFollowing()
      ? null
      : (this.chart.nowNote() ?? 'Follow-now is off. Select Now to go back.');
  });

  constructor() {
    afterNextRender(() => this.measure());
  }

  measure(): void {
    const scroller = this.scroller().nativeElement;
    const labelWidth = this.corner().nativeElement.offsetWidth;
    this.labelWidth.set(labelWidth);
    this.chart.viewWidth.set(Math.max(scroller.clientWidth - labelWidth, 0));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!('selectedServiceId' in changes)) {
      return;
    }
    const id = this.selectedServiceId();
    const key = id === null ? null : String(id);
    if (key !== this.chart.selectedKey()) {
      this.moveView(() => this.chart.reveal(key));
      this.dismissSheet();
    }
  }

  protected pick(bar: Bar<ChartService>, event: Event): void {
    if (this.chart.cardOpen() && this.chart.selectedKey() === bar.key) {
      this.closeCard(false);
      return;
    }
    this.moveView(() => this.chart.select(bar.key));
    this.afterSelect(event.currentTarget as HTMLElement);
  }

  protected keyOnBar(bar: Bar<ChartService>, event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      const next = this.chart.neighbor(bar.key, direction);
      if (next !== null) {
        this.moveView(() => this.chart.move(bar.key, direction));
        this.focusBar(next, false, this.chart.cardOpen());
      }
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      this.moveView(() => this.chart.showEdge(event.key === 'Home' ? 'start' : 'end'));
    }
  }

  protected closeOnEscape(event: Event): void {
    if (this.chart.cardOpen()) {
      event.preventDefault();
      this.closeCard(true);
    }
  }

  closeOutside(event: Event): void {
    const target = event.target as Node | null;
    const inSheet = target instanceof Element && target.closest('.bar-card-sheet') !== null;
    if (this.chart.cardOpen() && !this.host.nativeElement.contains(target) && !inSheet) {
      this.closeCard(false);
    }
  }

  protected closeCard(focus: boolean): void {
    const key = this.chart.selectedKey();
    this.moveView(() => this.chart.close());
    this.dismissSheet();
    this.barSelect.emit(null);
    if (focus && key !== null) {
      this.focusBar(key, true, false);
    }
  }

  protected act(name: string): void {
    const bar = this.chart.selectedBar();
    if (bar === null) {
      return;
    }
    if (name === zoomAction.name) {
      this.moveView(() => this.chart.zoomToService(bar.key));
      return;
    }
    this.chart.hideCard();
    this.dismissSheet();
    this.cardAction.emit({ name, serviceId: bar.service.service_id });
  }

  protected startSheetDrag(event: PointerEvent): void {
    this.sheetDragY = event.clientY;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected endSheetDrag(event: PointerEvent): void {
    if (this.sheetDragY !== null && event.clientY - this.sheetDragY > sheetDragPx) {
      this.closeCard(false);
    }
    this.sheetDragY = null;
  }

  private afterSelect(element: HTMLElement): void {
    this.barSelect.emit(this.chart.selectedBar()?.service.service_id ?? null);
    this.sheetMode.set(isNarrowScreen());
    if (this.sheetMode()) {
      this.openSheet();
      return;
    }
    const hostRect = this.host.nativeElement.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const roomBelow = window.innerHeight - rect.bottom;
    const above = roomBelow < cardRoomPx && rect.top > roomBelow;
    this.anchor.set({
      top: (above ? rect.top - cardGapPx : rect.bottom + cardGapPx) - hostRect.top,
      above,
    });
  }

  private openSheet(): void {
    if (this.sheetRef !== null) {
      return;
    }
    this.sheetRef = this.bottomSheet.open(this.sheetTemplate(), {
      hasBackdrop: false,
      disableClose: true,
      autoFocus: 'first-tabbable',
      scrollStrategy: this.overlay.scrollStrategies.noop(),
      restoreFocus: false,
      panelClass: 'bar-card-sheet',
      ariaLabel: 'Service details',
    });
  }

  private dismissSheet(): void {
    const ref = this.sheetRef;
    this.sheetRef = null;
    ref?.dismiss();
  }

  private focusBar(key: string, restore: boolean, select: boolean): void {
    afterNextRender(
      () => {
        const element = this.host.nativeElement.querySelector<HTMLElement>(
          `.bar[data-key="${key}"]`,
        );
        element?.focus({ preventScroll: restore });
        if (select && element) {
          this.afterSelect(element);
        }
      },
      { injector: this.injector },
    );
  }

  private moveView(change: () => void): void {
    const before = { pxPerS: this.chart.scale()?.pxPerS, left: this.chart.scrollLeft() };
    change();
    const pxPerS = this.chart.scale()?.pxPerS;
    const left = this.chart.scrollLeft();
    if (
      before.pxPerS === undefined ||
      pxPerS === undefined ||
      (before.pxPerS === pxPerS && before.left === left) ||
      prefersReducedMotion()
    ) {
      return;
    }
    const ratio = before.pxPerS / pxPerS;
    afterNextRender(
      () => {
        for (const layer of this.host.nativeElement.querySelectorAll<HTMLElement>(
          '.ticks, .track, .now-layer',
        )) {
          if (typeof layer.animate === 'function') {
            layer.animate(
              [
                {
                  transformOrigin: '0 0',
                  transform: `translateX(${left - before.left}px) scaleX(${ratio})`,
                },
                { transformOrigin: '0 0', transform: 'none' },
              ],
              { duration: zoomMotionMs, easing: 'ease-out' },
            );
          }
        }
      },
      { injector: this.injector },
    );
  }

  protected cutOf(left: number, width: number): Cut | null {
    const viewWidth = this.chart.viewWidth();
    const start = this.chart.scrollLeft();
    const before = Math.max(start - left, 0);
    const after = Math.max(left + width - start - viewWidth, 0);
    return viewWidth === 0 || (before === 0 && after === 0)
      ? null
      : { before, after, visible: Math.max(width - before - after, 0) };
  }

  protected atEdge(left: number): boolean {
    const shown = left - this.chart.scrollLeft();
    return shown < tickEdgePx || shown > this.chart.viewWidth() - tickEdgePx;
  }

  protected underNowTag(tick: { label: string; left: number }): boolean {
    const nowLeft = this.chart.nowLeft();
    if (nowLeft === null) {
      return false;
    }
    const tagHalf = textWidth(this.nowLabel(), nowTagFont) / 2 + nowTagPaddingPx;
    const tickHalf = textWidth(tick.label, tickFont) / 2;
    return Math.abs(tick.left - nowLeft) < tagHalf + tickHalf + nowTagGapPx;
  }

  protected scrolled(): void {
    this.chart.scrolled(this.scroller().nativeElement.scrollLeft);
  }

  protected tooltip(service: ChartService): string {
    const id = service.service_id === null ? '' : `#${service.service_id} `;
    return `${id}${ends(service)} · ${service.vehicle_id} · ${clock(service.start_s)} – ${clock(service.end_s)} · ${duration(service.end_s - service.start_s)}`;
  }

  protected barAriaLabel(service: ChartService, key: string): string {
    const id = service.service_id === null ? '' : `#${service.service_id} `;
    const level = this.chart.conflictLevels().get(key);
    const conflict =
      level === undefined ? '' : `, has a ${level === 'error' ? 'conflict' : 'warning'}`;
    return `${id}${ends(service)}, ${service.vehicle_id}, ${clock(service.start_s)} to ${clock(service.end_s)}${conflict}`;
  }
}

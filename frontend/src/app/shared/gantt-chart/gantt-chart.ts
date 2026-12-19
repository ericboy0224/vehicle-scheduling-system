import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { clock, duration, hourMinute } from '../clock';
import { textWidth } from '../text-width';
import {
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
  outsidePaddingPx,
  zoomSteps,
} from './gantt-chart-state';
import { OverviewStrip } from './overview-strip';

const tickEdgePx = 20;
const tickFont = "11px 'Roboto Mono', monospace";
const nowTagFont = '11px Roboto, sans-serif';
const nowTagPaddingPx = 7;
const nowTagGapPx = 4;

export interface Cut {
  before: number;
  after: number;
  visible: number;
}

@Component({
  host: {
    '(window:resize)': 'measure()',
    '[style.--bar-font]': 'barFont',
    '[style.--conflict-border.px]': 'conflictBorderPx',
    '[style.--gap-font]': 'gapFont',
    '[style.--gap-border.px]': 'gapBorderPx',
    '[style.--outside-padding.px]': 'outsidePaddingPx',
    '[style.--outside-border.px]': 'outsideBorderPx',
    '[style.--tick-font]': 'tickFont',
    '[style.--now-tag-font]': 'nowTagFont',
    '[style.--now-tag-padding.px]': 'nowTagPaddingPx',
  },
  imports: [MatButton, MatButtonToggle, MatButtonToggleGroup, MatTooltip, OverviewStrip],
  selector: 'app-gantt-chart',
  styleUrl: './gantt-chart.css',
  templateUrl: './gantt-chart.html',
})
export class GanttChart {
  readonly services = input.required<readonly ChartService[]>();
  readonly conflicts = input<readonly ChartConflict[]>([]);
  readonly heading = input.required<string>();
  readonly followAtStart = input(true);
  readonly openServiceIds = input<ReadonlySet<number>>(new Set());
  readonly barClick = output<number>();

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
  protected readonly outsidePaddingPx = outsidePaddingPx;
  protected readonly outsideBorderPx = outsideBorderPx;
  protected readonly tickFont = tickFont;
  protected readonly nowTagFont = nowTagFont;
  protected readonly nowTagPaddingPx = nowTagPaddingPx;
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly corner = viewChild.required<ElementRef<HTMLElement>>('corner');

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
  protected readonly status = computed(() =>
    this.chart.isFollowing()
      ? null
      : (this.chart.nowNote() ?? 'Follow-now is off. Select Now to go back.'),
  );

  constructor() {
    afterNextRender(() => this.measure());
  }

  measure(): void {
    const scroller = this.scroller().nativeElement;
    this.chart.viewWidth.set(
      Math.max(scroller.clientWidth - this.corner().nativeElement.offsetWidth, 0),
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

  protected isOpen(service: ChartService): boolean {
    return service.service_id !== null && this.openServiceIds().has(service.service_id);
  }

  protected tooltip(service: ChartService): string {
    const id = service.service_id === null ? '' : `#${service.service_id} `;
    return `${id}${ends(service)} · ${service.vehicle_id} · ${clock(service.start_s)} – ${clock(service.end_s)} · ${duration(service.end_s - service.start_s)}`;
  }

  protected barAriaLabel(service: ChartService, key: string): string {
    const id = service.service_id === null ? '' : `#${service.service_id} `;
    const conflict = this.chart.conflictKeys().has(key) ? ', has a conflict' : '';
    return `${id}${ends(service)}, ${service.vehicle_id}, ${clock(service.start_s)} to ${clock(service.end_s)}${conflict}`;
  }
}

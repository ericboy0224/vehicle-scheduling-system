import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { clock, hourMinute } from '../../shared/clock';
import { textWidth } from '../../shared/text-width';
import { OverviewStrip } from './overview-strip';
import {
  barFont,
  barLabel,
  barPaddingPx,
  conflictBorderPx,
  gapBorderPx,
  gapFont,
  gapLabel,
  gapPaddingPx,
  ScheduleViewerStore,
  type Service,
  zoomSteps,
} from './schedule-viewer-store';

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
    '[style.--tick-font]': 'tickFont',
    '[style.--now-tag-font]': 'nowTagFont',
    '[style.--now-tag-padding.px]': 'nowTagPaddingPx',
  },
  imports: [MatButton, MatButtonToggle, MatButtonToggleGroup, OverviewStrip],
  selector: 'app-gantt-chart',
  styleUrl: './gantt-chart.css',
  templateUrl: './gantt-chart.html',
})
export class GanttChart {
  protected readonly store = inject(ScheduleViewerStore);
  protected readonly zoomSteps = zoomSteps;
  protected readonly barLabel = barLabel;
  protected readonly gapLabel = gapLabel;
  protected readonly barFont = barFont;
  protected readonly gapFont = gapFont;
  protected readonly barPaddingPx = barPaddingPx;
  protected readonly conflictBorderPx = conflictBorderPx;
  protected readonly gapPaddingPx = gapPaddingPx;
  protected readonly gapBorderPx = gapBorderPx;
  protected readonly tickFont = tickFont;
  protected readonly nowTagFont = nowTagFont;
  protected readonly nowTagPaddingPx = nowTagPaddingPx;
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly corner = viewChild.required<ElementRef<HTMLElement>>('corner');

  protected readonly nowTransform = computed(() => `translateX(${this.store.nowLeft()}px)`);
  protected readonly nowLabel = computed(() => `Now ${hourMinute(this.store.now())}`);
  protected readonly nowButton = computed(() => {
    if (this.store.isFollowing()) {
      return 'Following now';
    }
    switch (this.store.nowSide()) {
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
    this.store.isFollowing()
      ? null
      : (this.store.nowNote() ?? 'Follow-now is off. Select Now to go back.'),
  );

  constructor() {
    afterNextRender(() => this.measure());
  }

  measure(): void {
    const scroller = this.scroller().nativeElement;
    this.store.viewWidth.set(
      Math.max(scroller.clientWidth - this.corner().nativeElement.offsetWidth, 0),
    );
  }

  protected cutOf(left: number, width: number): Cut | null {
    const viewWidth = this.store.viewWidth();
    const start = this.store.scrollLeft();
    const before = Math.max(start - left, 0);
    const after = Math.max(left + width - start - viewWidth, 0);
    return viewWidth === 0 || (before === 0 && after === 0)
      ? null
      : { before, after, visible: Math.max(width - before - after, 0) };
  }

  protected atEdge(left: number): boolean {
    const shown = left - this.store.scrollLeft();
    return shown < tickEdgePx || shown > this.store.viewWidth() - tickEdgePx;
  }

  protected underNowTag(tick: { label: string; left: number }): boolean {
    const nowLeft = this.store.nowLeft();
    if (nowLeft === null) {
      return false;
    }
    const tagHalf = textWidth(this.nowLabel(), nowTagFont) / 2 + nowTagPaddingPx;
    const tickHalf = textWidth(tick.label, tickFont) / 2;
    return Math.abs(tick.left - nowLeft) < tagHalf + tickHalf + nowTagGapPx;
  }

  protected scrolled(): void {
    this.store.scrolled(this.scroller().nativeElement.scrollLeft);
  }

  protected barAriaLabel(service: Service): string {
    const state = this.store.isOpen(service.service_id) ? 'open' : 'closed';
    const conflict = this.store.conflictServiceIds().has(service.service_id)
      ? ', has a conflict'
      : '';
    return `Service ${service.service_id} of ${service.vehicle_id}, ${clock(service.start_s)} to ${clock(service.end_s)}${conflict}, stops ${state}`;
  }
}

import { Component, computed, type ElementRef, input, output, viewChild } from '@angular/core';
import { type OverviewBar, type OverviewConflict } from './gantt-chart-state';

const rowPx = 7;
const edgePx = 3;
const minHeightPx = 30;

@Component({
  selector: 'app-overview-strip',
  styleUrl: './overview-strip.css',
  templateUrl: './overview-strip.html',
})
export class OverviewStrip {
  readonly bars = input.required<OverviewBar[]>();
  readonly rows = input.required<number>();
  readonly conflicts = input.required<OverviewConflict[]>();
  readonly now = input.required<number | null>();
  readonly visibleWindow = input.required<{ left: number; width: number }>();
  readonly labels = input.required<{ label: string; left: number }[]>();
  readonly windowMove = output<number>();

  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');
  private grabShare: number | null = null;

  protected readonly height = computed(() =>
    Math.max(minHeightPx, edgePx * 2 + this.rows() * rowPx),
  );
  protected top(row: number): number {
    return edgePx + row * rowPx;
  }

  protected grab(event: PointerEvent): void {
    event.preventDefault();
    this.strip().nativeElement.setPointerCapture(event.pointerId);
    const share = this.share(event);
    const { left, width } = this.visibleWindow();
    const inside = share >= left / 100 && share <= (left + width) / 100;
    this.grabShare = inside ? share - left / 100 : width / 200;
    this.windowMove.emit(share - this.grabShare);
  }

  protected drag(event: PointerEvent): void {
    if (this.grabShare !== null) {
      this.windowMove.emit(this.share(event) - this.grabShare);
    }
  }

  protected stop(): void {
    this.grabShare = null;
  }

  private share(event: PointerEvent): number {
    const rect = this.strip().nativeElement.getBoundingClientRect();
    return rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
  }
}

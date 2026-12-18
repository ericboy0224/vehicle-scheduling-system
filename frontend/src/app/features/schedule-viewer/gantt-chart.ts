import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { clock, hourMinute } from '../../shared/clock';
import { ScheduleViewerStore, type Service } from './schedule-viewer-store';

@Component({
  imports: [MatButton],
  selector: 'app-gantt-chart',
  styleUrl: './gantt-chart.css',
  templateUrl: './gantt-chart.html',
})
export class GanttChart {
  protected readonly store = inject(ScheduleViewerStore);

  protected readonly rangeText = computed(() => {
    const range = this.store.range();
    return range ? `${hourMinute(range.startS)} – ${hourMinute(range.endS)}` : '';
  });
  protected readonly nowTransform = computed(() => `translateX(${this.store.nowOffset()}%)`);
  protected readonly nowLabel = computed(() => `Now ${hourMinute(this.store.now())}`);

  protected barLabel(service: Service): string {
    const state = this.store.isOpen(service.service_id) ? 'open' : 'closed';
    const conflict = this.store.conflictServiceIds().has(service.service_id)
      ? ', has a conflict'
      : '';
    return `Service ${service.service_id} of ${service.vehicle_id}, ${clock(service.start_s)} to ${clock(service.end_s)}${conflict}, stops ${state}`;
  }
}

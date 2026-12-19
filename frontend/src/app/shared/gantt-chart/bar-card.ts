import { Component, computed, input, output } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { clock, duration } from '../clock';
import { conflictCount, hasBlockingConflict, isBlocking } from '../conflict-list/conflict-list';
import { plural } from '../plural';
import { cardStops, type ChartService, ends, serviceKind } from './gantt-chart-state';

export interface CardAction {
  readonly name: string;
  readonly label: string;
}

export interface CardConflict {
  readonly title: string;
  readonly message: string;
  readonly level: string;
}

@Component({
  host: { role: 'group', '[attr.aria-label]': 'title() + " details"' },
  imports: [MatButton, MatIconButton],
  selector: 'app-bar-card',
  styleUrl: './bar-card.css',
  templateUrl: './bar-card.html',
})
export class BarCard {
  readonly service = input.required<ChartService>();
  readonly conflicts = input<readonly CardConflict[]>([]);
  readonly actions = input<readonly CardAction[]>([]);
  readonly action = output<string>();
  readonly closed = output();

  protected readonly clock = clock;
  protected readonly duration = duration;
  protected readonly plural = plural;
  protected readonly isBlocking = isBlocking;
  protected readonly conflictCount = computed(() => conflictCount(this.conflicts()));
  protected readonly onlyWarnings = computed(() => !hasBlockingConflict(this.conflicts()));
  protected readonly title = computed(() => {
    const service = this.service();
    return service.service_id === null ? serviceKind(service) : `#${service.service_id}`;
  });
  protected readonly subtitle = computed(() => {
    const service = this.service();
    const kind = service.service_id === null ? 'Not saved yet' : serviceKind(service);
    return `${kind} · ${ends(service)}`;
  });
  protected readonly stops = computed(() => cardStops(this.service().path));
}

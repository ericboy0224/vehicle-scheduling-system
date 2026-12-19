import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';
import { conflictTitles } from '../../data-access/gateways/conflicts-gateway';
import { lowBatteryThreshold } from '../../domain/generated/track-map';
import { playbackSpeeds, type PlaybackSpeed, type VehicleState } from '../../domain/playback';
import { nodeKind } from '../../domain/track-graph';
import { clock } from '../../shared/clock';
import { plural } from '../../shared/plural';
import { type LegendItem, TrackMap } from '../../shared/track-map/track-map';
import { PlaybackStore } from './playback-store';
import { LoadFailure } from '../../shared/load-failure/load-failure';
import {
  conflictCount,
  hasBlockingConflict,
  isBlocking,
} from '../../shared/conflict-list/conflict-list';

const openOverlay = '.cdk-overlay-pane:not(:empty), dialog[open], [aria-modal="true"]';
const keyControl = [
  'button',
  'a[href]',
  'select',
  'textarea',
  'input:not([type="range"])',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="option"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
].join(', ');

export function activityText(vehicle: VehicleState): string {
  switch (vehicle.activity) {
    case 'service':
      return `Service #${vehicle.serviceId}`;
    case 'idle':
      return `Idle at ${vehicle.nodeId}`;
    case 'charging':
      return 'In yard, charging';
    case 'yard':
      return 'In yard';
  }
}

@Component({
  host: { '(document:keydown)': 'onKeydown($event)' },
  imports: [
    LoadFailure,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatRow,
    MatRowDef,
    MatSlider,
    MatSliderThumb,
    MatTable,
    TrackMap,
  ],
  providers: [PlaybackStore],
  selector: 'app-playback-page',
  styleUrl: './playback-page.css',
  templateUrl: './playback-page.html',
})
export class PlaybackPage {
  readonly store = inject(PlaybackStore);
  protected readonly clock = clock;
  protected readonly conflictTitles = conflictTitles;
  protected readonly speeds = playbackSpeeds;
  protected readonly lowBatteryThreshold = lowBatteryThreshold;
  protected readonly columns = ['vehicle', 'activity', 'node', 'battery'];
  protected readonly legend: readonly LegendItem[] = [
    { swatch: 'vehicle', text: 'Vehicle' },
    { swatch: 'held', text: 'Held node' },
    { swatch: 'in-conflict', text: 'Conflict' },
    { swatch: 'in-warning', text: 'Warning' },
    { text: '◀ ▶ Direction of travel' },
    { text: '○ Junction point' },
  ];

  protected readonly ready = computed(() => this.store.range() !== null);
  protected readonly startText = computed(() => this.timeText(this.store.range()?.startS));
  protected readonly endText = computed(() => this.timeText(this.store.range()?.endS));
  protected readonly playbackText = computed(() =>
    this.timeText(this.ready() ? this.store.playbackTimeS() : undefined),
  );
  protected readonly sliderValue = computed(() =>
    this.ready() ? Math.floor(this.store.playbackTimeS()) : 0,
  );
  protected readonly conflictCount = computed(() => conflictCount(this.store.conflicts()));
  protected readonly isBlocking = isBlocking;
  protected readonly hasBlockingConflict = hasBlockingConflict;
  protected readonly vehicleCount = computed(() => plural(this.store.vehicles().length, 'vehicle'));
  protected readonly trackVehicle = (_index: number, vehicle: VehicleState) => vehicle.vehicleId;
  protected readonly activityText = activityText;

  protected nodeKind(nodeId: string): string {
    const level = this.store.nodeLevels().get(nodeId);
    return level === undefined
      ? nodeKind(nodeId)
      : `in-${level === 'error' ? 'conflict' : 'warning'}`;
  }

  protected setSpeed(speed: PlaybackSpeed): void {
    this.store.speed.set(speed);
  }

  protected seek(event: Event): void {
    this.store.seek((event.target as HTMLInputElement).valueAsNumber);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (
      event.key !== ' ' ||
      event.repeat ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !this.ready() ||
      document.querySelector(openOverlay) !== null
    ) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest(keyControl) && !target.closest('.mat-button-toggle-checked')) {
      return;
    }
    event.preventDefault();
    this.store.toggle();
  }

  private timeText(seconds: number | undefined): string {
    return seconds === undefined ? '--:--:--' : clock(Math.floor(seconds));
  }
}

import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocomplete, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  type ErrorStateMatcher,
  MAT_NATIVE_DATE_FORMATS,
  MatOption,
  provideNativeDateAdapter,
} from '@angular/material/core';
import {
  MatError,
  MatFormField,
  MatLabel,
  MatPrefix,
  MatSuffix,
} from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect, type MatSelectChange } from '@angular/material/select';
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
import {
  MatTimepicker,
  MatTimepickerInput,
  MatTimepickerToggle,
} from '@angular/material/timepicker';
import { conflictTitles } from '../../data-access/gateways/conflicts-gateway';
import { clock } from '../../shared/clock';
import { plural } from '../../shared/plural';
import { TrackMap } from '../../shared/track-map/track-map';
import { ConflictList } from '../../shared/conflict-list/conflict-list';
import {
  maxStartS,
  maxStopTimeS,
  minStopTimeS,
  type PathRow,
  ScheduleEditorStore,
} from './schedule-editor-store';

const clockFormat: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
};

export const hourMinuteFormat: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
};

export function provideClockDateAdapter(format = clockFormat) {
  return provideNativeDateAdapter({
    ...MAT_NATIVE_DATE_FORMATS,
    display: {
      ...MAT_NATIVE_DATE_FORMATS.display,
      timeInput: format,
      timeOptionLabel: format,
    },
  });
}

type TimedRow = PathRow & { computed: string; errorStateMatcher: ErrorStateMatcher };

function orList(words: string[]): string {
  return words.length <= 2
    ? words.join(' or ')
    : `${words.slice(0, -1).join(', ')}, or ${words[words.length - 1]}`;
}

function computedTime(row: PathRow, index: number, last: number): string {
  if (row.timed === null) {
    return '';
  }
  const arrival = clock(row.timed.arrival_s);
  const departure = clock(row.timed.departure_s);
  if (row.kind === 'block') {
    return `${arrival}–${departure.slice(3)}`;
  }
  if (row.kind === 'yard' && index === 0) {
    return `dep ${departure}`;
  }
  if (row.kind === 'yard' && index === last) {
    return `arr ${arrival}`;
  }
  return `${arrival} → ${departure.slice(3)}`;
}

@Component({
  imports: [
    ConflictList,
    FormsModule,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatError,
    MatFormField,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIconButton,
    MatInput,
    MatLabel,
    MatOption,
    MatPrefix,
    MatRow,
    MatRowDef,
    MatSelect,
    MatSuffix,
    MatTable,
    MatTimepicker,
    MatTimepickerInput,
    MatTimepickerToggle,
    TrackMap,
  ],
  providers: [provideClockDateAdapter()],
  selector: 'app-service-drawer',
  styleUrl: './service-drawer.css',
  templateUrl: './service-drawer.html',
})
export class ServiceDrawer {
  protected readonly store = inject(ScheduleEditorStore);
  protected readonly clock = clock;
  protected readonly plural = plural;
  protected readonly conflictTitles = conflictTitles;
  protected readonly minStopTimeS = minStopTimeS;
  protected readonly maxStopTimeS = maxStopTimeS;
  protected readonly lastStartTime = clock(maxStartS);
  protected readonly columns = ['position', 'node', 'stopTime', 'computed'];
  protected readonly mapClickable = computed(() =>
    this.store.saving() ? [] : this.store.nextNodeIds(),
  );
  protected readonly replaces = computed(() => this.store.drawer()?.replaces ?? null);
  protected readonly rows = computed<TimedRow[]>(() => {
    const rows = this.store.pathRows();
    return rows.map((row, index) => ({
      ...row,
      computed: computedTime(row, index, rows.length - 1),
      errorStateMatcher: { isErrorState: () => !row.validStopTime },
    }));
  });
  protected readonly end = computed(() => {
    const service = this.store.impact()?.service;
    return service ? { time: clock(service.end_s), nodeId: service.path.at(-1)?.node_id } : null;
  });
  protected readonly vehicleHint = computed(() => {
    const vehicleIds = this.store.vehicleIds();
    const next = `Vehicle: V${this.store.nextVehicleNumber()} is the next free number.`;
    return vehicleIds.length === 0
      ? next
      : `${next} Pick ${orList(vehicleIds)} to reuse a vehicle, or type another number.`;
  });
  protected readonly vehicleErrorState: ErrorStateMatcher = {
    isErrorState: (control) => Boolean(control?.dirty) && this.store.vehicleId() === null,
  };
  protected readonly startTimeErrorState: ErrorStateMatcher = {
    isErrorState: (control) =>
      Boolean(control?.dirty) && (Boolean(control?.invalid) || this.store.startS() === null),
  };
  protected readonly trackRow = (index: number) => index;

  protected addNode(change: MatSelectChange<string | null>): void {
    if (change.value !== null) {
      this.store.addNode(change.value);
    }
    change.source.value = null;
  }
}

import { Component, computed, inject, Injector } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { type ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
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
import { firstValueFrom } from 'rxjs';
import { type TimedService } from '../../data-access/gateways/services-gateway';
import { isYard } from '../../domain/track-graph';
import { groupByVehicle } from '../../domain/vehicle';
import { clock, hourMinute, intervalText } from '../../shared/clock';
import { plural } from '../../shared/plural';
import { ConflictList } from './conflict-list';
import { GenerationStore } from './generation-store';
import { ReplaceDialog } from './replace-dialog';
import { provideClockDateAdapter } from './service-drawer';

const tickCount = 5;

interface Bar {
  left: number;
  width: number;
  conflict: boolean;
}

interface Lane {
  vehicleId: string;
  count: number;
  bars: Bar[];
  yardGaps: { left: number; width: number }[];
}

function startsInYard(service: TimedService): boolean {
  return isYard(service.path[0]?.node_id ?? '');
}

function endsInYard(service: TimedService): boolean {
  return isYard(service.path.at(-1)?.node_id ?? '');
}

function isYardService(service: TimedService): boolean {
  return startsInYard(service) || endsInYard(service);
}

@Component({
  imports: [
    ConflictList,
    FormsModule,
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
    MatHint,
    MatIconButton,
    MatInput,
    MatLabel,
    MatRow,
    MatRowDef,
    MatSuffix,
    MatTable,
    MatTimepicker,
    MatTimepickerInput,
    MatTimepickerToggle,
  ],
  providers: [provideClockDateAdapter()],
  selector: 'app-generation-drawer',
  styleUrl: './generation-drawer.css',
  templateUrl: './generation-drawer.html',
})
export class GenerationDrawer {
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  protected readonly store = inject(GenerationStore);
  protected readonly clock = clock;
  protected readonly hourMinute = hourMinute;
  protected readonly intervalText = intervalText;
  protected readonly plural = plural;
  protected readonly waitColumns = ['station', 'first', 'wait', 'interval', 'result'];

  protected readonly intervalErrorState: ErrorStateMatcher = {
    isErrorState: () => this.store.intervalError() !== null,
  };
  protected readonly startErrorState: ErrorStateMatcher = {
    isErrorState: () => this.store.startError() !== null,
  };
  protected readonly endErrorState: ErrorStateMatcher = {
    isErrorState: () => this.store.endError() !== null,
  };

  protected readonly minimumHint = computed(() => {
    const minimumS = this.store.minimumS();
    if (minimumS !== null) {
      return `Minimum ${intervalText(minimumS)}, from the traversal times and the 60 s stop time.`;
    }
    return this.store.minimum.error()
      ? 'The minimum interval cannot load.'
      : 'Reading the minimum interval…';
  });

  protected readonly summary = computed(() => {
    const preview = this.store.preview();
    if (preview === null || preview.services.length === 0) {
      return null;
    }
    const startS = Math.min(...preview.services.map((service) => service.start_s));
    const endS = Math.max(...preview.services.map((service) => service.end_s));
    const yardServices = preview.services.filter(isYardService).length;
    return {
      startS,
      endS,
      loops: preview.services.length - yardServices,
      yardServices,
    };
  });

  protected readonly ticks = computed(() => {
    const summary = this.summary();
    if (summary === null) {
      return [];
    }
    const stepS = Math.max(1, Math.ceil((summary.endS - summary.startS) / 3600 / tickCount)) * 3600;
    const ticks = [];
    for (
      let time = Math.ceil(summary.startS / stepS) * stepS;
      time <= summary.endS;
      time += stepS
    ) {
      ticks.push({ label: hourMinute(time), left: this.percent(time) });
    }
    return ticks;
  });

  protected readonly lanes = computed<Lane[]>(() => {
    const preview = this.store.preview();
    if (preview === null) {
      return [];
    }
    return groupByVehicle(preview.services).map(([vehicleId, services]) => {
      const sorted = [...services].sort((a, b) => a.start_s - b.start_s);
      const yardGaps = sorted
        .slice(1)
        .map((service, index) => ({ from: sorted[index], to: service }))
        .filter(({ from, to }) => endsInYard(from) && startsInYard(to) && to.start_s > from.end_s)
        .map(({ from, to }) => this.span(from.end_s, to.start_s));
      return {
        vehicleId,
        count: sorted.length,
        yardGaps,
        bars: sorted.map((service) => ({
          ...this.span(service.start_s, service.end_s),
          conflict: preview.conflicts.some(
            (conflict) =>
              conflict.vehicle_ids.includes(vehicleId) &&
              service.start_s <= conflict.end_s &&
              conflict.start_s <= service.end_s,
          ),
        })),
      };
    });
  });

  private percent(timeS: number): number {
    const summary = this.summary();
    if (summary === null || summary.endS === summary.startS) {
      return 0;
    }
    return ((timeS - summary.startS) / (summary.endS - summary.startS)) * 100;
  }

  private span(startS: number, endS: number): { left: number; width: number } {
    const left = this.percent(startS);
    return { left, width: this.percent(endS) - left };
  }

  protected async openApply(): Promise<void> {
    if (!this.store.canApply()) {
      return;
    }
    this.store.openApply();
    const dialogRef = this.dialog.open(ReplaceDialog, {
      injector: this.injector,
      width: '520px',
      maxWidth: 'calc(100vw - 32px)',
      ariaLabelledBy: 'replace-title',
    });
    await firstValueFrom(dialogRef.afterClosed());
  }
}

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
import { conflictTitles } from '../../data-access/gateways/conflicts-gateway';
import { type TimedService } from '../../data-access/gateways/services-gateway';
import { isYard } from '../../domain/track-graph';
import { clock, intervalText } from '../../shared/clock';
import { GanttChart } from '../../shared/gantt-chart/gantt-chart';
import { plural } from '../../shared/plural';
import { ConflictList, hasBlockingConflict } from '../../shared/conflict-list/conflict-list';
import { GenerationStore } from './generation-store';
import { ReplaceDialog } from './replace-dialog';
import { provideClockDateAdapter } from './service-drawer';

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
    GanttChart,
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
  protected readonly conflictTitles = conflictTitles;
  protected readonly hasBlockingConflict = hasBlockingConflict;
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

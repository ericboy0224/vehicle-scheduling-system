import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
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
import { ConflictList } from '../../shared/conflict-list/conflict-list';
import { plural } from '../../shared/plural';
import { BlockConfigStore } from './block-config-store';

export const listLimit = 8;

@Component({
  imports: [
    ConflictList,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatRow,
    MatRowDef,
    MatTable,
  ],
  selector: 'app-impact-dialog',
  styleUrl: './impact-dialog.css',
  templateUrl: './impact-dialog.html',
})
export class ImpactDialog {
  private readonly dialogRef = inject(MatDialogRef<ImpactDialog>);
  protected readonly store = inject(BlockConfigStore);
  protected readonly plural = plural;
  protected readonly conflictTitles = conflictTitles;
  protected readonly listLimit = listLimit;
  protected readonly columns = ['block', 'now', 'next', 'difference'];

  protected readonly lead = computed(() => {
    const impact = this.store.impact();
    if (impact === null || impact.state === 'failed') {
      return null;
    }
    if (!impact.applyFailed) {
      return 'Nothing is saved yet. Apply saves all changes together, or none of them.';
    }
    if (impact.state === 'checking') {
      return 'Nothing was saved. The schedule changed after the check, so the impact is checked again.';
    }
    return impact.dryRun.conflicts.length > 0
      ? 'Nothing was saved. The schedule changed after the check, and the changes now add new conflicts.'
      : 'Nothing was saved. The schedule changed after the check. Read the new impact, then apply again.';
  });

  protected readonly rows = computed(() => {
    const savedTimes = this.store.savedTimes();
    return (this.store.impact()?.changes ?? []).map((change) => {
      const now = savedTimes.get(change.block_id) ?? change.traversal_time_s;
      const difference = change.traversal_time_s - now;
      return {
        blockId: change.block_id,
        now,
        next: change.traversal_time_s,
        difference: `${difference > 0 ? '+' : ''}${difference} s`,
        longer: difference > 0,
      };
    });
  });

  protected async apply(): Promise<void> {
    this.dialogRef.disableClose = true;
    await this.store.apply();
    this.dialogRef.disableClose = false;
    if (this.store.impact() === null) {
      this.dialogRef.close();
    }
  }

  protected close(): void {
    this.dialogRef.close();
  }
}

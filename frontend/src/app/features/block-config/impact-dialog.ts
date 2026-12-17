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
import { type Conflict } from '../../data-access/gateways/blocks-gateway';
import { plural } from '../../shared/plural';
import { BlockConfigStore } from './block-config-store';

const conflictTitles: Record<Conflict['kind'], string> = {
  overlap: 'Overlap conflict',
  continuity: 'Continuity conflict',
  occupancy: 'Occupancy conflict',
  low_battery: 'Low-battery conflict',
  insufficient_charge: 'Insufficient-charge conflict',
};

function listWords(words: string[]): string {
  if (words.length <= 2) {
    return words.join(' and ');
  }
  return `${words.slice(0, -1).join(', ')}, and ${words[words.length - 1]}`;
}

@Component({
  imports: [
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
  protected readonly columns = ['block', 'now', 'next', 'difference'];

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

  protected conflictBlocks(conflict: Conflict): string {
    return conflict.block_ids.length > 1
      ? `${listWords(conflict.block_ids)} together`
      : listWords(conflict.block_ids);
  }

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

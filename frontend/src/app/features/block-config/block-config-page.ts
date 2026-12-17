import { Component, computed, inject, Injector } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { type ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatSuffix } from '@angular/material/form-field';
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
import { firstValueFrom } from 'rxjs';
import { plural } from '../../shared/plural';
import {
  BlockConfigStore,
  type BlockRow,
  maxTraversalTimeS,
  minTraversalTimeS,
} from './block-config-store';
import { ImpactDialog } from './impact-dialog';

type TableRow = (BlockRow & { errorStateMatcher: ErrorStateMatcher }) | number;

@Component({
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
  imports: [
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
    MatInput,
    MatRow,
    MatRowDef,
    MatSuffix,
    MatTable,
  ],
  providers: [BlockConfigStore],
  selector: 'app-block-config-page',
  styleUrl: './block-config-page.css',
  templateUrl: './block-config-page.html',
})
export class BlockConfigPage {
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  readonly store = inject(BlockConfigStore);
  protected readonly plural = plural;
  protected readonly minTraversalTimeS = minTraversalTimeS;
  protected readonly maxTraversalTimeS = maxTraversalTimeS;
  protected readonly columns = ['block', 'traversalTime', 'change'];
  protected readonly savedBlockIds = computed(() => new Set(this.store.savedBlockIds()));
  protected readonly tableRows = computed<TableRow[]>(() =>
    this.store.blocks.isLoading()
      ? [30, 45, 38, 50, 33, 42, 36, 48]
      : this.store.rows().map((row) => ({
          ...row,
          errorStateMatcher: { isErrorState: () => !row.valid },
        })),
  );
  protected readonly isPlaceholder = (_index: number, row: TableRow) => typeof row === 'number';
  protected readonly trackRow = (index: number, row: TableRow) =>
    typeof row === 'number' ? index : row.block.block_id;

  protected async submit(): Promise<void> {
    const checked = this.store.submit();
    const dialogRef = this.dialog.open(ImpactDialog, {
      injector: this.injector,
      width: '640px',
      maxWidth: 'calc(100vw - 32px)',
      position: { top: '120px' },
      ariaLabelledBy: 'impact-title',
    });
    await firstValueFrom(dialogRef.afterClosed());
    this.store.cancel();
    await checked;
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.store.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }
}

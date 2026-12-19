import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, ElementRef, inject, Injector, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { type ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';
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
import { firstValueFrom, map } from 'rxjs';
import { blockIds, interlockGroups } from '../../domain/generated/track-map';
import { blockLinks, interlockGroupOf } from '../../domain/track-graph';
import { plural } from '../../shared/plural';
import { type LegendItem, TrackMap } from '../../shared/track-map/track-map';
import {
  BlockConfigStore,
  type BlockRow,
  maxTraversalTimeS,
  minTraversalTimeS,
} from './block-config-store';
import { ImpactDialog } from './impact-dialog';
import { LoadFailure } from '../../shared/load-failure/load-failure';

type TableRow =
  | (BlockRow & { errorStateMatcher: ErrorStateMatcher; links: string; group: number | null })
  | number;

const wideQuery = '(min-width: 1100px)';

@Component({
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
  imports: [
    LoadFailure,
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
    MatSlideToggle,
    MatSuffix,
    MatTable,
    TrackMap,
  ],
  providers: [BlockConfigStore],
  selector: 'app-block-config-page',
  styleUrl: './block-config-page.css',
  templateUrl: './block-config-page.html',
})
export class BlockConfigPage {
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trackMap = viewChild.required(TrackMap);
  readonly store = inject(BlockConfigStore);
  readonly unsavedCount = this.store.unsavedCount;
  protected readonly plural = plural;
  protected readonly minTraversalTimeS = minTraversalTimeS;
  protected readonly maxTraversalTimeS = maxTraversalTimeS;
  protected readonly blockIds = blockIds;
  protected readonly columns = ['block', 'links', 'interlock', 'traversalTime', 'change'];
  protected readonly legend = computed<LegendItem[]>(() => [
    { swatch: 'lit', text: 'Row in focus' },
    { swatch: 'changed', text: 'Unsaved change' },
    { swatch: 'faulty', text: 'Not valid' },
    ...(this.store.interlockOverlay()
      ? interlockGroups.map((_, index): LegendItem => ({
          swatch: `group group-${index}`,
          text: `Group ${index + 1}`,
        }))
      : []),
    { text: 'Click a block to edit its row' },
  ]);
  protected readonly describeBlock = (blockId: string): string =>
    [
      this.store.changedBlockIds().includes(blockId) ? 'Unsaved change.' : '',
      this.store.invalidBlockIds().includes(blockId) ? 'Not valid.' : '',
    ]
      .filter(Boolean)
      .join(' ');
  protected readonly blockInstructions = (select: string): string =>
    `Press ${select} to edit its row.`;
  protected readonly wide = toSignal(
    inject(BreakpointObserver)
      .observe(wideQuery)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );
  protected readonly savedBlockIds = computed(() => new Set(this.store.savedBlockIds()));
  protected readonly tableRows = computed<TableRow[]>(() =>
    this.store.blocks.isLoading() && this.store.blockList().length === 0
      ? [30, 45, 38, 50, 33, 42, 36, 48]
      : this.store.rows().map((row) => ({
          ...row,
          errorStateMatcher: { isErrorState: () => !row.valid },
          links: blockLinks(row.block.block_id),
          group: interlockGroupOf(row.block.block_id),
        })),
  );
  protected readonly tables = computed(() => {
    const rows = this.tableRows();
    const half = Math.ceil(rows.length / 2);
    return this.wide() ? [rows.slice(0, half), rows.slice(half)] : [rows];
  });
  protected readonly isPlaceholder = (_index: number, row: TableRow) => typeof row === 'number';
  protected readonly trackRow = (index: number, row: TableRow) =>
    typeof row === 'number' ? index : row.block.block_id;

  protected tableLabel(rows: readonly TableRow[]): string {
    const first = rows[0];
    const last = rows.at(-1);
    return this.tables().length > 1 && typeof first === 'object' && typeof last === 'object'
      ? `Traversal time of ${first.block.block_id} to ${last.block.block_id}`
      : 'Traversal time of each block';
  }

  protected focusRow(blockId: string): void {
    this.store.focusedBlockId.set(blockId);
    this.trackMap().reveal(blockId);
  }

  protected editRow(blockId: string): void {
    const field = this.host.nativeElement.querySelector<HTMLInputElement>(`#time-${blockId}`);
    field?.focus();
    field?.select();
  }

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

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import {
  type Block,
  BlocksGateway,
  type ErrorResponse,
  type Impact,
  maxTraversalTimeS,
  minTraversalTimeS,
  toErrorResponse,
  type TraversalTimeChange,
} from '../../data-access/gateways/blocks-gateway';

export { maxTraversalTimeS, minTraversalTimeS };

export interface BlockRow {
  block: Block;
  draft: number | null;
  valid: boolean;
  changed: boolean;
}

export type ImpactState =
  | { state: 'checking'; changes: TraversalTimeChange[] }
  | { state: 'checked' | 'applying'; changes: TraversalTimeChange[]; dryRun: Impact }
  | {
      state: 'failed';
      changes: TraversalTimeChange[];
      step: 'check' | 'apply';
      error: ErrorResponse;
    };

function isTraversalTime(value: number | null): value is number {
  return (
    value !== null &&
    Number.isInteger(value) &&
    value >= minTraversalTimeS &&
    value <= maxTraversalTimeS
  );
}

@Injectable()
export class BlockConfigStore {
  private readonly gateway = inject(BlocksGateway);

  readonly blocks = resource({ loader: () => this.gateway.list() });
  readonly drafts = signal<ReadonlyMap<string, number | null>>(new Map());
  readonly impact = signal<ImpactState | null>(null);
  readonly savedBlockIds = signal<string[]>([]);
  readonly hoveredBlockId = signal<string | null>(null);
  readonly focusedBlockId = signal<string | null>(null);
  readonly interlockOverlay = signal(true);
  readonly litBlockId = computed(() => this.hoveredBlockId() ?? this.focusedBlockId());

  readonly blockList = computed(() => (this.blocks.hasValue() ? this.blocks.value() : []));
  readonly savedTimes = computed(
    () => new Map(this.blockList().map((block) => [block.block_id, block.traversal_time_s])),
  );
  readonly rows = computed<BlockRow[]>(() => {
    const drafts = this.drafts();
    return this.blockList().map((block) => {
      const draft = drafts.has(block.block_id)
        ? (drafts.get(block.block_id) ?? null)
        : block.traversal_time_s;
      const valid = isTraversalTime(draft);
      return { block, draft, valid, changed: valid && draft !== block.traversal_time_s };
    });
  });
  readonly changes = computed<TraversalTimeChange[]>(() =>
    this.rows()
      .filter((row) => row.changed)
      .map((row) => ({ block_id: row.block.block_id, traversal_time_s: row.draft ?? 0 })),
  );
  readonly changedBlockIds = computed(() => this.changes().map((change) => change.block_id));
  readonly invalidBlockIds = computed(() =>
    this.rows()
      .filter((row) => !row.valid)
      .map((row) => row.block.block_id),
  );
  readonly unsavedCount = computed(() => this.changes().length + this.invalidBlockIds().length);
  readonly hasUnsavedChanges = computed(() => this.unsavedCount() > 0);
  readonly canSubmit = computed(
    () => this.changes().length > 0 && this.invalidBlockIds().length === 0,
  );

  reload(): void {
    this.blocks.reload();
  }

  setDraft(blockId: string, value: number | null): void {
    this.drafts.update((drafts) => new Map(drafts).set(blockId, value));
  }

  undo(blockId: string): void {
    this.drafts.update((drafts) => {
      const next = new Map(drafts);
      next.delete(blockId);
      return next;
    });
  }

  discardAll(): void {
    this.drafts.set(new Map());
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const changes = this.changes();
    const checking: ImpactState = { state: 'checking', changes };
    this.savedBlockIds.set([]);
    this.impact.set(checking);
    try {
      const dryRun = await this.gateway.dryRun(changes);
      this.replaceImpact(checking, { state: 'checked', changes, dryRun });
    } catch (error) {
      this.replaceImpact(checking, {
        state: 'failed',
        changes,
        step: 'check',
        error: toErrorResponse(error),
      });
    }
  }

  async apply(): Promise<void> {
    const checked = this.impact();
    if (checked?.state !== 'checked') {
      return;
    }
    const applying: ImpactState = { ...checked, state: 'applying' };
    this.impact.set(applying);
    try {
      const blocks = await this.gateway.change(checked.changes);
      this.blocks.set(blocks);
      this.drafts.set(new Map());
      this.savedBlockIds.set(checked.changes.map((change) => change.block_id));
      this.replaceImpact(applying, null);
    } catch (error) {
      this.replaceImpact(applying, {
        state: 'failed',
        changes: checked.changes,
        step: 'apply',
        error: toErrorResponse(error),
      });
    }
  }

  cancel(): void {
    this.impact.set(null);
  }

  private replaceImpact(expected: ImpactState, next: ImpactState | null): void {
    if (this.impact() === expected) {
      this.impact.set(next);
    }
  }
}

import { computed, inject, Injectable, linkedSignal, resource, signal } from '@angular/core';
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
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { reloadOnReconnect } from '../../data-access/stores/reload-on-reconnect';
import { hasBlockingConflict } from '../../shared/conflict-list/conflict-list';

export { maxTraversalTimeS, minTraversalTimeS };

export interface BlockRow {
  block: Block;
  draft: number | null;
  valid: boolean;
  changed: boolean;
}

export type ImpactState =
  | { state: 'checking'; changes: TraversalTimeChange[]; applyFailed?: true }
  | {
      state: 'checked' | 'applying';
      changes: TraversalTimeChange[];
      dryRun: Impact;
      applyFailed?: true;
    }
  | {
      state: 'failed';
      changes: TraversalTimeChange[];
      step: 'check' | 'apply';
      error: ErrorResponse;
    };

const newConflictCode = 'new_conflict';

export const staleImpactError: ErrorResponse = {
  code: 'stale_impact',
  message: 'The saved traversal times changed while this dialog was open.',
  field_errors: [],
};

function sameTimes(
  first: ReadonlyMap<string, number>,
  second: ReadonlyMap<string, number>,
): boolean {
  return first.size === second.size && [...first].every(([id, time]) => second.get(id) === time);
}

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
  private readonly events = inject(ScheduleEventsGateway);

  private readonly readVersion = linkedSignal<string | undefined, string | null>({
    source: () => this.events.version(),
    computation: (version, previous) =>
      previous?.source !== undefined && version !== previous.source
        ? (version ?? null)
        : (previous?.value ?? null),
  });
  private readonly reconnect = reloadOnReconnect(this.events);
  readonly blocks = resource({
    params: () => ({ version: this.readVersion(), reconnect: this.reconnect.key() }),
    loader: () => this.reconnect.watch(this.gateway.list()),
  });
  private readonly shownBlocks = linkedSignal<Block[] | undefined, Block[]>({
    source: () => (this.blocks.hasValue() ? this.blocks.value() : undefined),
    computation: (blocks, previous) => blocks ?? previous?.value ?? [],
  });
  readonly drafts = signal<ReadonlyMap<string, number | null>>(new Map());
  private readonly impactState = signal<ImpactState | null>(null);
  private readonly impactBaseline = signal<ReadonlyMap<string, number>>(new Map());
  readonly impact = computed<ImpactState | null>(() => {
    const impact = this.impactState();
    const waiting = impact?.state === 'checking' || impact?.state === 'checked';
    return impact && waiting && !sameTimes(this.impactBaseline(), this.savedTimes())
      ? { state: 'failed', changes: impact.changes, step: 'check', error: staleImpactError }
      : impact;
  });
  readonly savedBlockIds = signal<string[]>([]);
  readonly hoveredBlockId = signal<string | null>(null);
  readonly focusedBlockId = signal<string | null>(null);
  readonly interlockOverlay = signal(true);
  readonly litBlockId = computed(() => this.hoveredBlockId() ?? this.focusedBlockId());

  readonly blockList = this.shownBlocks.asReadonly();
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

  readonly canApply = computed(() => {
    const impact = this.impact();
    return impact?.state === 'checked' && !hasBlockingConflict(impact.dryRun.conflicts);
  });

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
    this.savedBlockIds.set([]);
    this.impactBaseline.set(this.savedTimes());
    await this.check({ state: 'checking', changes: this.changes() });
  }

  async apply(): Promise<void> {
    const checked = this.impact();
    if (checked?.state !== 'checked' || !this.canApply()) {
      return;
    }
    const applying: ImpactState = { ...checked, state: 'applying' };
    this.impactState.set(applying);
    try {
      const blocks = await this.gateway.change(checked.changes);
      this.blocks.set(blocks);
      this.drafts.set(new Map());
      this.savedBlockIds.set(checked.changes.map((change) => change.block_id));
      this.replaceImpact(applying, null);
    } catch (error) {
      const failure = toErrorResponse(error);
      if (failure.code === newConflictCode && this.impactState() === applying) {
        await this.check({ state: 'checking', changes: checked.changes, applyFailed: true });
        return;
      }
      this.replaceImpact(applying, {
        state: 'failed',
        changes: checked.changes,
        step: 'apply',
        error: failure,
      });
    }
  }

  cancel(): void {
    this.impactState.set(null);
  }

  private async check(checking: ImpactState & { state: 'checking' }): Promise<void> {
    this.impactState.set(checking);
    try {
      const dryRun = await this.gateway.dryRun(checking.changes);
      this.replaceImpact(checking, { ...checking, state: 'checked', dryRun });
    } catch (error) {
      this.replaceImpact(checking, {
        state: 'failed',
        changes: checking.changes,
        step: 'check',
        error: toErrorResponse(error),
      });
    }
  }

  private replaceImpact(expected: ImpactState, next: ImpactState | null): void {
    if (this.impactState() === expected) {
      this.impactState.set(next);
    }
  }
}

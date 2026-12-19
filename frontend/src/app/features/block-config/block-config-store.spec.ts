import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type Block,
  BlocksGateway,
  type Impact,
  type TraversalTimeChange,
} from '../../data-access/gateways/blocks-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import {
  BlockConfigStore,
  maxTraversalTimeS,
  minTraversalTimeS,
  staleImpactError,
} from './block-config-store';

class FakeBlocksGateway {
  blocks: Block[] = [
    { block_id: 'B1', traversal_time_s: 30 },
    { block_id: 'B2', traversal_time_s: 40 },
    { block_id: 'B3', traversal_time_s: 50 },
  ];
  conflicts: Impact['conflicts'] = [];
  failure: unknown = null;
  readonly dryRunCalls: TraversalTimeChange[][] = [];
  readonly changeCalls: TraversalTimeChange[][] = [];

  lists = 0;

  list(): Promise<Block[]> {
    this.lists += 1;
    return Promise.resolve(this.blocks);
  }

  dryRun(changes: TraversalTimeChange[]): Promise<Impact> {
    this.dryRunCalls.push(changes);
    return this.failure === null
      ? Promise.resolve({ changes, conflicts: this.conflicts, services: [] })
      : Promise.reject(this.failure);
  }

  change(changes: TraversalTimeChange[]): Promise<Block[]> {
    this.changeCalls.push(changes);
    if (this.failure !== null) {
      return Promise.reject(this.failure);
    }
    return Promise.resolve(
      this.blocks.map(
        (block) => changes.find((change) => change.block_id === block.block_id) ?? block,
      ),
    );
  }
}

describe('BlockConfigStore', () => {
  let gateway: FakeBlocksGateway;
  let store: BlockConfigStore;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;

  async function event(next: string, blocks: Block[]) {
    gateway.blocks = blocks;
    version.set(next);
    await vi.waitFor(() => expect(store.savedTimes()).toEqual(timesOf(blocks)));
  }

  const timesOf = (blocks: Block[]) =>
    new Map(blocks.map((block) => [block.block_id, block.traversal_time_s]));

  beforeEach(async () => {
    gateway = new FakeBlocksGateway();
    version = signal<string | undefined>(undefined);
    connections = signal(0);
    TestBed.configureTestingModule({
      providers: [
        BlockConfigStore,
        { provide: BlocksGateway, useValue: gateway },
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
      ],
    });
    store = TestBed.inject(BlockConfigStore);
    await vi.waitFor(() => expect(store.blocks.hasValue()).toBe(true));
  });

  it('should list each block with its saved value as the draft', () => {
    expect(store.rows().map((row) => [row.block.block_id, row.draft, row.changed])).toEqual([
      ['B1', 30, false],
      ['B2', 40, false],
      ['B3', 50, false],
    ]);
    expect(store.hasUnsavedChanges()).toBe(false);
    expect(store.canSubmit()).toBe(false);
  });

  it('should mark a valid draft that differs from the saved value as a change', () => {
    store.setDraft('B2', 45);
    expect(store.changes()).toEqual([{ block_id: 'B2', traversal_time_s: 45 }]);
    expect(store.unsavedCount()).toBe(1);
    expect(store.canSubmit()).toBe(true);
  });

  it('should not count a draft equal to the saved value as a change', () => {
    store.setDraft('B2', 45);
    store.setDraft('B2', 40);
    expect(store.changes()).toEqual([]);
    expect(store.hasUnsavedChanges()).toBe(false);
  });

  it.each([0, 3601, 12.5, null])('should mark the draft %s as not valid', (value) => {
    store.setDraft('B1', 45);
    store.setDraft('B3', value);
    expect(store.invalidBlockIds()).toEqual(['B3']);
    expect(store.rows()[2].changed).toBe(false);
    expect(store.unsavedCount()).toBe(2);
    expect(store.canSubmit()).toBe(false);
  });

  it('should take the traversal time range from the API contract', () => {
    expect([minTraversalTimeS, maxTraversalTimeS]).toEqual([1, 3600]);
    store.setDraft('B1', minTraversalTimeS);
    store.setDraft('B2', maxTraversalTimeS);
    expect(store.invalidBlockIds()).toEqual([]);
    store.setDraft('B1', minTraversalTimeS - 1);
    store.setDraft('B2', maxTraversalTimeS + 1);
    expect(store.invalidBlockIds()).toEqual(['B1', 'B2']);
  });

  it('should undo one row and discard all rows', () => {
    store.setDraft('B1', 45);
    store.setDraft('B2', 0);
    store.undo('B1');
    expect(store.changes()).toEqual([]);
    expect(store.invalidBlockIds()).toEqual(['B2']);
    store.discardAll();
    expect(store.hasUnsavedChanges()).toBe(false);
    expect(store.rows()[1].draft).toBe(40);
  });

  it('should undo a row that is not valid back to the saved value', () => {
    store.setDraft('B2', null);
    store.undo('B2');
    expect(store.rows()[1]).toMatchObject({ draft: 40, valid: true, changed: false });
    expect(store.invalidBlockIds()).toEqual([]);
    expect(store.hasUnsavedChanges()).toBe(false);
  });

  it('should open the impact in the checking state, then show the dry run', async () => {
    store.setDraft('B1', 45);
    const checked = store.submit();
    expect(store.impact()?.state).toBe('checking');
    await checked;
    expect(gateway.dryRunCalls).toEqual([[{ block_id: 'B1', traversal_time_s: 45 }]]);
    expect(store.impact()).toEqual({
      state: 'checked',
      changes: [{ block_id: 'B1', traversal_time_s: 45 }],
      dryRun: { changes: [{ block_id: 'B1', traversal_time_s: 45 }], conflicts: [], services: [] },
    });
  });

  it('should show the error state when the dry run fails', async () => {
    gateway.failure = new Error('offline');
    store.setDraft('B1', 45);
    await store.submit();
    const impact = store.impact();
    expect(impact?.state).toBe('failed');
    expect(impact?.state === 'failed' && impact.step).toBe('check');
    expect(impact?.state === 'failed' && impact.error.code).toBe('unexpected');
    expect(store.changes()).toHaveLength(1);
  });

  it('should keep the drafts on cancel and ignore a late dry run', async () => {
    store.setDraft('B1', 45);
    const checked = store.submit();
    store.cancel();
    await checked;
    expect(store.impact()).toBeNull();
    expect(store.changes()).toEqual([{ block_id: 'B1', traversal_time_s: 45 }]);
    expect(gateway.changeCalls).toEqual([]);
  });

  it('should send no dry run when a row is not valid', async () => {
    store.setDraft('B1', 45);
    store.setDraft('B2', 0);
    await store.submit();
    expect(store.impact()).toBeNull();
    expect(gateway.dryRunCalls).toEqual([]);
  });

  it('should not apply changes that add a new conflict', async () => {
    gateway.conflicts = [
      {
        kind: 'occupancy',
        message: 'Service 1 and service 2 hold B1.',
        service_ids: [1, 2],
        vehicle_ids: ['V1', 'V2'],
        node_ids: ['B1'],
        start_s: 28800,
        end_s: 28830,
        block_ids: ['B1'],
        level: 'error',
      },
    ];
    store.setDraft('B1', 45);
    await store.submit();
    expect(store.impact()?.state).toBe('checked');
    expect(store.canApply()).toBe(false);
    await store.apply();
    expect(gateway.changeCalls).toEqual([]);
    expect(store.impact()?.state).toBe('checked');
    expect(store.changes()).toHaveLength(1);
  });

  it('should allow an apply when the impact has only a warning', async () => {
    gateway.conflicts = [
      {
        kind: 'yard_return',
        message:
          'V1 ends the day at P1A at 08:01:45, not in the yard. Add a service back to the yard.',
        service_ids: [1],
        vehicle_ids: ['V1'],
        node_ids: ['P1A'],
        start_s: 28905,
        end_s: 28905,
        block_ids: ['B1'],
        level: 'warning',
      },
    ];
    store.setDraft('B1', 45);
    await store.submit();
    expect(store.impact()?.state).toBe('checked');
    expect(store.canApply()).toBe(true);
  });

  it('should apply all changes and keep the saved blocks', async () => {
    store.setDraft('B1', 45);
    store.setDraft('B3', 20);
    await store.submit();
    expect(store.canApply()).toBe(true);
    const applied = store.apply();
    expect(store.impact()?.state).toBe('applying');
    expect(store.canApply()).toBe(false);
    await applied;
    expect(gateway.changeCalls).toEqual([
      [
        { block_id: 'B1', traversal_time_s: 45 },
        { block_id: 'B3', traversal_time_s: 20 },
      ],
    ]);
    expect(store.impact()).toBeNull();
    expect(store.blockList().map((block) => block.traversal_time_s)).toEqual([45, 40, 20]);
    expect(store.hasUnsavedChanges()).toBe(false);
    expect(store.savedBlockIds()).toEqual(['B1', 'B3']);
  });

  it('should keep the drafts when the apply step fails', async () => {
    store.setDraft('B1', 45);
    await store.submit();
    gateway.failure = {
      code: 'validation_error',
      message: 'The request is not valid.',
      field_errors: [],
    };
    await store.apply();
    const impact = store.impact();
    expect(impact?.state === 'failed' && impact.step).toBe('apply');
    expect(impact?.state === 'failed' && impact.error.message).toBe('The request is not valid.');
    expect(store.changes()).toHaveLength(1);
    expect(store.savedBlockIds()).toEqual([]);
  });

  it('should run the dry run again when the apply finds a new conflict', async () => {
    store.setDraft('B1', 45);
    await store.submit();
    const newConflict = {
      kind: 'overlap' as const,
      message: 'Service 1 and service 2 of V1 overlap.',
      service_ids: [1, 2],
      vehicle_ids: ['V1'],
      node_ids: ['B1'],
      start_s: 28800,
      end_s: 28810,
      block_ids: ['B1'],
      level: 'error' as const,
    };
    gateway.change = (changes) => {
      gateway.changeCalls.push(changes);
      gateway.conflicts = [newConflict];
      return Promise.reject({
        code: 'new_conflict',
        message: 'The change adds a new conflict. Service 1 and service 2 of V1 overlap.',
        field_errors: [],
      });
    };
    await store.apply();
    await vi.waitFor(() => expect(store.impact()?.state).toBe('checked'));
    const impact = store.impact();
    expect(impact?.state === 'checked' && impact.applyFailed).toBe(true);
    expect(impact?.state === 'checked' && impact.dryRun.conflicts).toEqual([newConflict]);
    expect(gateway.dryRunCalls).toHaveLength(2);
    expect(store.canApply()).toBe(false);
    expect(store.changes()).toHaveLength(1);
  });

  it('should load the blocks once for the first schedule event and again for a new version', async () => {
    version.set('a-0');
    TestBed.tick();
    await Promise.resolve();
    expect(gateway.lists).toBe(1);
    await event('a-1', [
      { block_id: 'B1', traversal_time_s: 35 },
      { block_id: 'B2', traversal_time_s: 40 },
      { block_id: 'B3', traversal_time_s: 50 },
    ]);
    expect(gateway.lists).toBe(2);
  });

  it('should keep every draft when the saved blocks change and drop a draft equal to them', async () => {
    version.set('a-0');
    TestBed.tick();
    store.setDraft('B1', 35);
    store.setDraft('B2', 45);
    store.setDraft('B3', 0);
    await event('a-1', [
      { block_id: 'B1', traversal_time_s: 35 },
      { block_id: 'B2', traversal_time_s: 41 },
      { block_id: 'B3', traversal_time_s: 50 },
    ]);
    expect(store.rows().map((row) => [row.block.block_id, row.draft, row.changed])).toEqual([
      ['B1', 35, false],
      ['B2', 45, true],
      ['B3', 0, false],
    ]);
    expect(store.changes()).toEqual([{ block_id: 'B2', traversal_time_s: 45 }]);
    expect(store.invalidBlockIds()).toEqual(['B3']);
    expect(store.unsavedCount()).toBe(2);
  });

  it('should ask for a new Submit when the saved blocks change under an open impact', async () => {
    version.set('a-0');
    TestBed.tick();
    store.setDraft('B2', 45);
    await store.submit();
    expect(store.impact()?.state).toBe('checked');
    await event(
      'a-1',
      gateway.blocks.map((block) => ({ ...block })),
    );
    expect(store.impact()?.state).toBe('checked');
    await event('a-2', [
      { block_id: 'B1', traversal_time_s: 31 },
      { block_id: 'B2', traversal_time_s: 40 },
      { block_id: 'B3', traversal_time_s: 50 },
    ]);
    expect(store.impact()).toEqual({
      state: 'failed',
      changes: [{ block_id: 'B2', traversal_time_s: 45 }],
      step: 'check',
      error: staleImpactError,
    });
    await store.apply();
    expect(gateway.changeCalls).toEqual([]);
    await store.submit();
    expect(store.impact()?.state).toBe('checked');
  });
});

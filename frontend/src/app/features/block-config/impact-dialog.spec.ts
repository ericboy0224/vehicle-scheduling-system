import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { type TraversalTimeChange } from '../../data-access/gateways/blocks-gateway';
import { BlockConfigStore, type ImpactState } from './block-config-store';
import { ImpactDialog } from './impact-dialog';

const changes: TraversalTimeChange[] = [
  { block_id: 'B3', traversal_time_s: 45 },
  { block_id: 'B5', traversal_time_s: 20 },
];

class FakeStore {
  readonly impact = signal<ImpactState | null>(null);
  readonly savedTimes = signal(
    new Map([
      ['B3', 30],
      ['B5', 30],
    ]),
  );
  readonly canApply = computed(() => {
    const impact = this.impact();
    return impact?.state === 'checked' && impact.dryRun.conflicts.length === 0;
  });
  readonly apply = vi.fn(async () => this.impact.set(null));
}

describe('ImpactDialog', () => {
  let store: FakeStore;
  let close: ReturnType<typeof vi.fn>;

  async function render(impact: ImpactState): Promise<HTMLElement> {
    store = new FakeStore();
    store.impact.set(impact);
    close = vi.fn();
    TestBed.configureTestingModule({
      imports: [ImpactDialog],
      providers: [
        { provide: BlockConfigStore, useValue: store },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(ImpactDialog);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function text(element: Element): string {
    return element.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function buttons(element: HTMLElement): HTMLButtonElement[] {
    return Array.from(element.querySelectorAll('button'));
  }

  it('should show the checking state with Close', async () => {
    const element = await render({ state: 'checking', changes });
    expect(text(element)).toContain('Impact of 2 changes');
    expect(text(element)).toContain('Checking the impact of 2 changes.');
    expect(buttons(element).map(text)).toEqual(['Close']);
    buttons(element)[0].click();
    expect(close).toHaveBeenCalled();
  });

  it('should name each conflict kind and the blocks that cause it', async () => {
    const element = await render({
      state: 'checked',
      changes,
      dryRun: {
        changes,
        services: [],
        conflicts: [
          {
            kind: 'low_battery',
            message: 'Low.',
            service_ids: [1],
            vehicle_ids: ['V1'],
            node_ids: ['B3'],
            start_s: 28800,
            end_s: 28830,
            block_ids: [],
          },
          {
            kind: 'insufficient_charge',
            message: 'Short.',
            service_ids: [2],
            vehicle_ids: ['V2'],
            node_ids: ['Y'],
            start_s: 28800,
            end_s: 28800,
            block_ids: ['B3', 'B5', 'B9'],
          },
        ],
      },
    });
    const conflicts = Array.from(element.querySelectorAll('.conflict'), (conflict) =>
      Array.from(conflict.querySelectorAll('span, .conflict-message'), text),
    );
    expect(conflicts).toEqual([
      ['Low-battery conflict', 'Low.'],
      ['Insufficient-charge conflict', 'B3, B5, and B9 together', 'Short.'],
    ]);
    expect(buttons(element).map(text)).toEqual(['Cancel', 'Apply 2 changes']);
    expect(buttons(element)[1].disabled).toBe(true);
    expect(text(element.querySelector('.blocked') as Element)).toBe(
      'You cannot apply, because the changes add new conflicts. Change the drafts, then submit again.',
    );
  });

  it('should apply and close the dialog', async () => {
    const element = await render({
      state: 'checked',
      changes,
      dryRun: { changes, conflicts: [], services: [] },
    });
    expect(text(element)).toContain('No new conflicts. You can apply.');
    expect(element.querySelector('.blocked')).toBeNull();
    expect(element.querySelector('table')?.classList).toContain('mat-mdc-table');
    expect(
      Array.from(element.querySelectorAll('tbody tr'), (row) => Array.from(row.children, text)),
    ).toEqual([
      ['B3', '30 s', '45 s', '+15 s'],
      ['B5', '30 s', '20 s', '-10 s'],
    ]);
    buttons(element)[1].click();
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
    expect(store.apply).toHaveBeenCalled();
  });

  it('should show progress and disable the buttons while the changes apply', async () => {
    const element = await render({
      state: 'applying',
      changes,
      dryRun: { changes, conflicts: [], services: [] },
    });
    expect(text(element)).toContain('Saving 2 changes.');
    expect(element.querySelector('.result')).toBeNull();
    expect(buttons(element).map(text)).toEqual(['Cancel', 'Apply 2 changes']);
    expect(buttons(element).every((button) => button.disabled)).toBe(true);
  });

  it('should show the error of a failed apply step', async () => {
    const element = await render({
      state: 'failed',
      changes,
      step: 'apply',
      error: {
        code: 'validation_error',
        message: 'The request is not valid.',
        field_errors: [{ field: 'changes.0.traversal_time_s', message: 'Too large.' }],
      },
    });
    expect(text(element)).toContain('Apply failed');
    expect(text(element)).toContain('The request is not valid.');
    expect(text(element)).toContain('changes.0.traversal_time_s: Too large.');
    expect(text(element)).toContain('Nothing was saved. Your changes are still on the page.');
    expect(buttons(element).map(text)).toEqual(['Close']);
  });
});

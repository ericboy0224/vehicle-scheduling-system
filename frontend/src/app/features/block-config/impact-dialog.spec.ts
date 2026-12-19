import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import {
  type Conflict,
  type Impact,
  type TraversalTimeChange,
} from '../../data-access/gateways/blocks-gateway';
import { BlockConfigStore, type ImpactState } from './block-config-store';
import { ImpactDialog, listLimit } from './impact-dialog';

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

  function conflict(index: number): Conflict {
    return {
      kind: index % 2 === 0 ? 'low_battery' : 'insufficient_charge',
      message: `Conflict ${index}.`,
      service_ids: [index],
      vehicle_ids: ['V1'],
      node_ids: ['B3'],
      start_s: 28800,
      end_s: 28830,
      block_ids: ['B3'],
      level: 'error',
    };
  }

  it('should list each conflict as one row of the shared conflict list, up to the limit', async () => {
    const conflicts = Array.from({ length: listLimit + 3 }, (_, index) => conflict(index));
    const element = await render({
      state: 'checked',
      changes,
      dryRun: { changes, services: [], conflicts },
    });
    expect(text(element.querySelector('.conflict-count') as Element)).toBe('11 new conflicts');
    const rows = Array.from(element.querySelectorAll('app-conflict-list .failure'), text);
    expect(rows).toHaveLength(listLimit);
    expect(rows.slice(0, 2)).toEqual([
      'Low-battery conflict: Conflict 0.',
      'Insufficient-charge conflict: Conflict 1.',
    ]);
    expect(text(element.querySelector('app-conflict-list .more') as Element)).toBe('and 3 more');
    expect(buttons(element).map(text)).toEqual(['Cancel', 'Apply 2 changes']);
    expect(buttons(element)[1].disabled).toBe(true);
    expect(text(element.querySelector('.blocked') as Element)).toBe(
      'You cannot apply, because the changes add new conflicts. Change the drafts, then submit again.',
    );
  });

  it('should say Apply failed and that nothing was saved after the check ran again', async () => {
    const element = await render({
      state: 'checked',
      changes,
      applyFailed: true,
      dryRun: { changes, services: [], conflicts: [conflict(0)] },
    });
    expect(text(element.querySelector('h2') as Element)).toBe('Apply failed');
    expect(text(element.querySelector('.lead') as Element)).toBe(
      'Nothing was saved. The schedule changed after the check, and the changes now add new conflicts.',
    );
    expect(text(element)).not.toContain('Nothing is saved yet');
    expect(element.querySelectorAll('app-conflict-list .failure')).toHaveLength(1);
    expect(buttons(element)[1].disabled).toBe(true);
  });

  function service(
    serviceId: number,
    startS: number,
    endS: number,
  ): Impact['services'][number]['after'] {
    return { service_id: serviceId, vehicle_id: 'V1', start_s: startS, end_s: endS, path: [] };
  }

  it('should list each service time change with its old and new times, up to the limit', async () => {
    const services = [
      { before: service(7, 28800, 29100), after: service(7, 28810, 29110) },
      ...Array.from({ length: listLimit + 1 }, (_, index) => ({
        before: service(20 + index, 30000, 30300),
        after: service(20 + index, 30000, 30310),
      })),
    ];
    const element = await render({
      state: 'checked',
      changes,
      dryRun: { changes, conflicts: [], services },
    });
    expect(text(element.querySelector('.section-head span') as Element)).toBe(
      '10 services change times',
    );
    const rows = Array.from(element.querySelectorAll('.services tbody tr'), (row) =>
      Array.from(row.children, text),
    );
    expect(rows).toHaveLength(listLimit);
    expect(rows.slice(0, 2)).toEqual([
      ['7', 'V1', '08:00:00 → 08:00:10', '08:05:00 → 08:05:10'],
      ['20', 'V1', '08:20:00', '08:25:00 → 08:25:10'],
    ]);
    expect(text(element.querySelector('.services .more') as Element)).toBe('and 2 more');
  });

  it('should say when no service changes times', async () => {
    const element = await render({
      state: 'checked',
      changes,
      dryRun: {
        changes,
        conflicts: [],
        services: [{ before: service(7, 28800, 29100), after: service(7, 28800, 29110) }],
      },
    });
    expect(text(element.querySelector('.section-head span') as Element)).toBe(
      '1 service changes times',
    );
    store.impact.set({
      state: 'checked',
      changes,
      dryRun: { changes, conflicts: [], services: [] },
    });
    await vi.waitFor(() => expect(text(element)).toContain('No service changes times.'));
    expect(element.querySelector('.services')).toBeNull();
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
    expect(text(element)).not.toContain('Nothing is saved yet');
    expect(buttons(element).map(text)).toEqual(['Close']);
  });
});

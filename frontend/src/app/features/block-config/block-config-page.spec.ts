import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus, signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideGeneratedClient } from '../../data-access/generated-client';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { blockIds } from '../../domain/generated/track-map';
import { blockLinks } from '../../domain/track-graph';
import { BlockConfigPage } from './block-config-page';

const blocks = Array.from({ length: 14 }, (_, index) => ({
  block_id: `B${index + 1}`,
  traversal_time_s: 30,
}));

let viewportWidth = 900;
const mediaListeners: { query: string; handler: (event: { matches: boolean }) => void }[] = [];

function matchesWidth(query: string): boolean {
  const min = /min-width:\s*(\d+)px/.exec(query);
  const max = /max-width:\s*(\d+)px/.exec(query);
  return (!min || viewportWidth >= Number(min[1])) && (!max || viewportWidth <= Number(max[1]));
}

function resize(width: number): void {
  viewportWidth = width;
  for (const { query, handler } of mediaListeners) {
    handler({ matches: matchesWidth(query) });
  }
}

describe('BlockConfigPage', () => {
  let fixture: ComponentFixture<BlockConfigPage>;
  let element: HTMLElement;
  let httpTesting: HttpTestingController;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;

  beforeEach(async () => {
    viewportWidth = 900;
    mediaListeners.length = 0;
    vi.stubGlobal('matchMedia', (query: string) => ({
      media: query,
      get matches() {
        return matchesWidth(query);
      },
      addListener: (handler: (event: { matches: boolean }) => void) =>
        mediaListeners.push({ query, handler }),
      removeListener: () => undefined,
    }));
    version = signal<string | undefined>('a-0');
    connections = signal(0);
    TestBed.configureTestingModule({
      imports: [BlockConfigPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGeneratedClient(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(BlockConfigPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
    vi.unstubAllGlobals();
  });

  async function reply(method: string, body: object | null, status = 200) {
    const request = await vi.waitFor(() =>
      httpTesting.expectOne(
        (candidate) =>
          candidate.method === method &&
          candidate.url.startsWith('/api/blocks') &&
          (method !== 'POST' || candidate.url === '/api/blocks/dry-run'),
      ),
    );
    request.flush(body, { status, statusText: status === 200 ? 'OK' : 'Error' });
    await fixture.whenStable();
    return request;
  }

  async function load() {
    await reply('GET', blocks);
  }

  function text(root: Element | null): string {
    return root?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function dialog(): Element | null {
    return document.querySelector('mat-dialog-container');
  }

  function button(name: string, root: ParentNode = document): HTMLButtonElement {
    const found = Array.from(root.querySelectorAll('button')).find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
    if (!found) {
      throw new Error(`No button named ${name}`);
    }
    return found;
  }

  function input(blockId: string): HTMLInputElement {
    const found = element.querySelector<HTMLInputElement>(`#time-${blockId}`);
    if (!found) {
      throw new Error(`No input for ${blockId}`);
    }
    return found;
  }

  function row(blockId: string): HTMLTableRowElement {
    return input(blockId).closest('tr') as HTMLTableRowElement;
  }

  function mapBlock(blockId: string): SVGGElement {
    const found = [...element.querySelectorAll<SVGGElement>('app-track-map g.block')].find(
      (candidate) => candidate.querySelector('.label')?.textContent?.trim() === blockId,
    );
    if (!found) {
      throw new Error(`No map block ${blockId}`);
    }
    return found;
  }

  async function settle() {
    for (let round = 0; round < 2; round += 1) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  function bar(): string {
    return text(element.querySelector('.action-bar'));
  }

  async function type(blockId: string, value: string) {
    const field = input(blockId);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  function click(name: string) {
    button(name).click();
    fixture.detectChanges();
  }

  async function submitTwoChanges() {
    await load();
    await type('B3', '45');
    await type('B5', '20');
    click('Submit 2 changes');
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
  }

  it('01 should show placeholder rows while the blocks load', async () => {
    expect(element.querySelectorAll('tr.placeholder')).toHaveLength(8);
    expect(bar()).toContain('No unsaved changes');
    expect(button('Submit').disabled).toBe(true);
    expect(button('Discard all').disabled).toBe(true);
    await load();
  });

  it('02 should show the load error and load again on Try again', async () => {
    await reply('GET', null, 500);
    expect(text(element.querySelector('app-load-failure [role="alert"]'))).toContain(
      'The backend does not answer. The blocks cannot load.',
    );
    expect(element.querySelectorAll('tbody tr')).toHaveLength(0);
    click('Try again');
    await load();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(14);
  });

  it('02 should load again by itself when the schedule events connect again', async () => {
    await reply('GET', null, 502);
    expect(element.querySelector('app-load-failure')).not.toBeNull();
    connections.set(1);
    await load();
    expect(element.querySelector('app-load-failure')).toBeNull();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(14);
  });

  it('02 should not read again on a reconnect after a good load', async () => {
    await load();
    connections.set(1);
    await fixture.whenStable();
    httpTesting.expectNone('/api/blocks');
  });

  it('03 should list each block as an input with no changes', async () => {
    await load();
    expect(text(element.querySelector('.range'))).toBe(
      '14 blocks · whole seconds from 1 to 3600 · Submit shows the impact of all changes before anything saves.',
    );
    expect(element.querySelectorAll('tbody tr')).toHaveLength(14);
    expect(element.querySelector('table')?.classList).toContain('mat-mdc-table');
    expect(input('B1').closest('mat-form-field')?.classList).toContain(
      'mat-form-field-appearance-outline',
    );
    expect(input('B1').getAttribute('aria-label')).toBe('Traversal time of B1 in seconds');
    expect(text(row('B1').querySelector('[role="rowheader"]'))).toBe('B1');
    expect(text(row('B1').querySelector('.mat-mdc-form-field-text-suffix'))).toBe('s');
    await vi.waitFor(() => expect(input('B1').value).toBe('30'));
    expect(bar()).toContain('No unsaved changes');
    expect(button('Submit').disabled).toBe(true);
  });

  it('04 should show the error of a row that is not valid and block Submit', async () => {
    await load();
    await type('B3', '45');
    await type('B7', '0');
    expect(row('B7').classList).toContain('invalid');
    expect(text(row('B7').querySelector('mat-error'))).toBe('Enter a whole number from 1 to 3600.');
    expect(row('B7').querySelector('mat-form-field')?.classList).toContain(
      'mat-form-field-invalid',
    );
    expect(input('B7').classList).not.toContain('ng-touched');
    expect(row('B3').querySelector('mat-error')).toBeNull();
    expect(input('B7').getAttribute('aria-invalid')).toBe('true');
    expect(input('B7').getAttribute('aria-describedby')).toBe('error-B7');
    expect(bar()).toContain('2 unsaved changes');
    expect(bar()).toContain('1 not valid: B7');
    expect(button('Submit').disabled).toBe(true);
    expect(button('Discard all').disabled).toBe(false);
  });

  it('05 should show each change with Undo and enable Submit', async () => {
    await load();
    await type('B3', '45');
    await type('B5', '20');
    expect(row('B3').classList).toContain('changed');
    expect(text(row('B3'))).toContain('30 s → 45 s');
    expect(bar()).toContain('2 unsaved changes');
    expect(button('Submit 2 changes').disabled).toBe(false);
  });

  it('should undo one row', async () => {
    await load();
    await type('B3', '45');
    click('Undo the change of B3');
    expect(row('B3').classList).not.toContain('changed');
    await vi.waitFor(() => expect(input('B3').value).toBe('30'));
    expect(bar()).toContain('No unsaved changes');
  });

  it('should undo a row that is not valid', async () => {
    await load();
    await type('B7', '0');
    expect(row('B7').querySelector('.change-chip')).toBeNull();
    click('Undo the change of B7');
    expect(row('B7').classList).not.toContain('invalid');
    await vi.waitFor(() => expect(input('B7').value).toBe('30'));
    expect(bar()).toContain('No unsaved changes');
  });

  it('should keep the impact dialog open and show progress while the changes apply', async () => {
    await submitTwoChanges();
    await reply('POST', { changes: [], conflicts: [], services: [] });
    await vi.waitFor(() => expect(button('Apply 2 changes', dialog() as Element)).toBeTruthy());
    click('Apply 2 changes');
    await vi.waitFor(() => expect(text(dialog())).toContain('Saving 2 changes.'));
    expect(text(dialog())).not.toContain('No new conflicts');
    expect(button('Cancel', dialog() as Element).disabled).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    await fixture.whenStable();
    expect(dialog()).not.toBeNull();
    await reply('PUT', blocks);
    await vi.waitFor(() => expect(dialog()).toBeNull());
  });

  it('should discard all rows', async () => {
    await load();
    await type('B3', '45');
    await type('B7', '0');
    click('Discard all');
    expect(element.querySelectorAll('tr.changed, tr.invalid')).toHaveLength(0);
    await vi.waitFor(() => expect(input('B7').value).toBe('30'));
    expect(bar()).toContain('No unsaved changes');
  });

  it('should not count a draft equal to the saved value', async () => {
    await load();
    await type('B3', '45');
    await type('B3', '30');
    expect(row('B3').classList).not.toContain('changed');
    expect(bar()).toContain('No unsaved changes');
    expect(button('Submit').disabled).toBe(true);
  });

  it('06 should open the dialog in the checking state', async () => {
    await submitTwoChanges();
    expect(text(dialog())).toContain('Impact of 2 changes');
    expect(text(dialog())).toContain('Checking the impact of 2 changes.');
    expect(button('Close', dialog() as Element)).toBeTruthy();
    const dryRun = await reply('POST', { changes: [], conflicts: [], services: [] });
    expect(dryRun.request.body).toEqual({
      changes: [
        { block_id: 'B3', traversal_time_s: 45 },
        { block_id: 'B5', traversal_time_s: 20 },
      ],
    });
  });

  it('07 should show the conflicts and keep Apply disabled while they exist', async () => {
    await submitTwoChanges();
    await reply('POST', {
      changes: [],
      services: [],
      conflicts: [
        {
          kind: 'occupancy',
          message: 'Service 101 and service 102 hold B3 at the same time.',
          service_ids: [101, 102],
          block_ids: ['B3'],
          level: 'error',
        },
        {
          kind: 'overlap',
          message: 'Services 101 and 102 meet in interlock group 2.',
          service_ids: [101, 102],
          block_ids: ['B3', 'B5'],
          level: 'error',
        },
      ],
    });
    await vi.waitFor(() => expect(text(dialog())).toContain('2 new conflicts'));
    expect(text(dialog())).toContain('Occupancy conflict');
    expect(text(dialog())).toContain('Service 101 and service 102 hold B3 at the same time.');
    expect(text(dialog())).toContain(
      'You cannot apply, because the changes add new conflicts. Change the drafts, then submit again.',
    );
    const apply = button('Apply 2 changes', dialog() as Element);
    expect(apply.disabled).toBe(true);
    apply.click();
    await fixture.whenStable();
    httpTesting.expectNone((candidate) => candidate.method === 'PUT');
    expect(bar()).toContain('2 unsaved changes');
  });

  it('10 should apply and mark the saved blocks', async () => {
    await submitTwoChanges();
    await reply('POST', { changes: [], conflicts: [], services: [] });
    const apply = await vi.waitFor(() => button('Apply 2 changes', dialog() as Element));
    expect(apply.disabled).toBe(false);
    apply.click();
    const saved = blocks.map((block) =>
      block.block_id === 'B3'
        ? { ...block, traversal_time_s: 45 }
        : block.block_id === 'B5'
          ? { ...block, traversal_time_s: 20 }
          : block,
    );
    const change = await reply('PUT', saved);
    expect(change.request.body).toEqual({
      changes: [
        { block_id: 'B3', traversal_time_s: 45 },
        { block_id: 'B5', traversal_time_s: 20 },
      ],
    });
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(text(element.querySelector('.saved-message'))).toBe('✓2 blocks saved: B3, B5.');
    expect(text(row('B3'))).toContain('Saved');
    expect(text(row('B1'))).not.toContain('Saved');
    expect(bar()).toContain('No unsaved changes');
  });

  it('08 should show no conflicts and the difference of each change', async () => {
    await submitTwoChanges();
    await reply('POST', { changes: [], conflicts: [], services: [] });
    await vi.waitFor(() => expect(text(dialog())).toContain('No new conflicts. You can apply.'));
    const cells = Array.from(dialog()?.querySelectorAll('tbody tr') ?? [], (tableRow) =>
      Array.from(tableRow.children, text),
    );
    expect(cells).toEqual([
      ['B3', '30 s', '45 s', '+15 s'],
      ['B5', '30 s', '20 s', '-10 s'],
    ]);
    expect(button('Apply 2 changes', dialog() as Element).disabled).toBe(false);
  });

  it('09 should show the error state when the dry run fails and keep the drafts', async () => {
    await submitTwoChanges();
    await reply('POST', null, 500);
    await vi.waitFor(() => expect(text(dialog())).toContain('Impact check failed'));
    expect(text(dialog())).toContain('The backend failed with HTTP status 500. Try again later.');
    click('Close');
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(bar()).toContain('2 unsaved changes');
    expect(row('B3').classList).toContain('changed');
  });

  it('should keep the drafts on Cancel', async () => {
    await submitTwoChanges();
    await reply('POST', { changes: [], conflicts: [], services: [] });
    await vi.waitFor(() => expect(button('Cancel', dialog() as Element)).toBeTruthy());
    click('Cancel');
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(bar()).toContain('2 unsaved changes');
    expect(button('Submit 2 changes').disabled).toBe(false);
  });

  it('should ask before unload only when unsaved changes exist', async () => {
    await load();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    await type('B3', '45');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('should show the links and the interlock group of each block from the track map file', async () => {
    await load();
    const cell = (blockId: string, column: string) =>
      text(row(blockId).querySelector(`.mat-column-${column}`));
    expect(blockIds.map((blockId) => cell(blockId, 'links'))).toEqual(blockIds.map(blockLinks));
    expect(cell('B5', 'links')).toBe('B3, B4 → P2A');
    expect(cell('B1', 'links')).toBe('Y ↔ P1A');
    expect(cell('B1', 'interlock')).toBe('Group 1');
    expect(cell('B7', 'interlock')).toBe('Group 3');
    expect(cell('B5', 'interlock')).toBe('None');
    expect(row('B13').querySelector('.group')?.classList).toContain('group-1');
  });

  it('should light the block of a hovered or focused row on the map', async () => {
    await load();
    await settle();
    row('B7').dispatchEvent(new MouseEvent('mouseenter'));
    await settle();
    expect(mapBlock('B7').classList).toContain('lit');
    expect(row('B7').classList).toContain('lit');
    row('B7').dispatchEvent(new MouseEvent('mouseleave'));
    await settle();
    expect(mapBlock('B7').classList).not.toContain('lit');
    input('B12').focus();
    await settle();
    expect(mapBlock('B12').classList).toContain('lit');
    input('B12').blur();
    await settle();
    expect(mapBlock('B12').classList).not.toContain('lit');
  });

  it('should focus the row input when a user selects its block on the map', async () => {
    await load();
    await settle();
    const target = element.querySelector<HTMLElement>('[aria-label="Block B12"]');
    target?.focus();
    target?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(document.activeElement).toBe(input('B12'));
    expect(mapBlock('B12').classList).toContain('lit');
    expect(element.querySelector('[aria-label="Platform P1A"]')?.getAttribute('tabindex')).not.toBe(
      '0',
    );
  });

  it('should show changed and faulty blocks on the map in the style of their rows', async () => {
    await load();
    await type('B9', '45');
    await type('B11', '0');
    await settle();
    expect(mapBlock('B9').classList).toContain('changed');
    expect(mapBlock('B11').classList).toContain('faulty');
    expect(mapBlock('B11').classList).not.toContain('changed');
    const description = (name: string) =>
      (element.querySelector(`[aria-label="${name}"]`)?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' ');
    const instruction = 'Press Enter or Space to edit its row.';
    expect(description('Block B9')).toBe(`Unsaved change. ${instruction}`);
    expect(description('Block B11')).toBe(`Not valid. ${instruction}`);
    click('Undo the change of B9');
    await settle();
    expect(mapBlock('B9').classList).not.toContain('changed');
  });

  it('should give the map the block legend with the interlock groups', async () => {
    await load();
    await settle();
    const legend = () =>
      [...element.querySelectorAll('app-track-map .legend > span')].map((item) =>
        item.textContent?.trim(),
      );
    expect(legend()).toEqual([
      'Row in focus',
      'Unsaved change',
      'Not valid',
      'Group 1',
      'Group 2',
      'Group 3',
      'Click a block to edit its row',
    ]);
    element.querySelector<HTMLButtonElement>('mat-slide-toggle button')?.click();
    await settle();
    expect(legend()).not.toContain('Group 1');
  });

  it('should load the saved blocks again on a new schedule version and keep the drafts', async () => {
    await load();
    await type('B3', '45');
    await type('B5', '20');
    await settle();
    version.set('a-1');
    fixture.detectChanges();
    expect(input('B3').value).toBe('45');
    await reply(
      'GET',
      blocks.map((block) => (block.block_id === 'B3' ? { ...block, traversal_time_s: 45 } : block)),
    );
    await settle();
    expect(input('B3').value).toBe('45');
    expect(input('B5').value).toBe('20');
    expect(mapBlock('B3').classList).not.toContain('changed');
    expect(mapBlock('B5').classList).toContain('changed');
    expect(button('Submit 1 change')).toBeTruthy();
  });

  it('should ask for a new Submit when the saved blocks change under the impact dialog', async () => {
    await submitTwoChanges();
    await reply('POST', { changes: [], conflicts: [], services: [] });
    await settle();
    expect(text(dialog())).toContain('No new conflicts. You can apply.');
    version.set('a-1');
    fixture.detectChanges();
    await reply(
      'GET',
      blocks.map((block) =>
        block.block_id === 'B1'
          ? { ...block, traversal_time_s: block.traversal_time_s + 1 }
          : block,
      ),
    );
    await settle();
    expect(text(dialog())).toContain('Impact check failed');
    expect(text(dialog())).toContain(
      'The saved traversal times changed while this dialog was open. Nothing was saved. Your changes are still on the page. Close this dialog and submit again.',
    );
    expect(() => button('Apply 2 changes')).toThrow();
  });

  it('should turn the interlock overlay off and on', async () => {
    await load();
    await settle();
    expect(element.querySelectorAll('app-track-map .overlay line')).toHaveLength(10);
    element.querySelector<HTMLButtonElement>('mat-slide-toggle button')?.click();
    await settle();
    expect(element.querySelector('app-track-map .overlay')).toBeNull();
  });

  it('should show two tables at 1100 px and wider and one table below', async () => {
    await load();
    expect(element.querySelectorAll('table')).toHaveLength(1);
    resize(1100);
    await settle();
    const tables = [...element.querySelectorAll('table')];
    expect(tables.map((table) => table.getAttribute('aria-label'))).toEqual([
      'Traversal time of B1 to B7',
      'Traversal time of B8 to B14',
    ]);
    expect(tables.map((table) => table.querySelectorAll('tbody tr').length)).toEqual([7, 7]);
    expect(element.querySelector('.tables')?.classList).toContain('two');
    resize(1099);
    await settle();
    expect(element.querySelectorAll('table')).toHaveLength(1);
    expect(element.querySelector('table')?.getAttribute('aria-label')).toBe(
      'Traversal time of each block',
    );
  });
});

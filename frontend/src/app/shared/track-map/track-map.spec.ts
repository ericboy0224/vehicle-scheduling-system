import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Mark, TrackMap, type TrackMapLegend } from './track-map';
import { areas, blocks, markRow } from './track-map-drawing';

@Component({
  imports: [TrackMap],
  template: `<app-track-map
    [path]="path()"
    [clickable]="clickable()"
    [selectable]="selectable()"
    [marks]="marks()"
    [held]="held()"
    [inConflict]="inConflict()"
    [lit]="lit()"
    [unsaved]="unsaved()"
    [invalid]="invalid()"
    [interlockOverlay]="interlockOverlay()"
    [interactive]="interactive()"
    [legend]="legend()"
    (nodeClick)="clicks.push($event)"
  />`,
})
class Host {
  readonly path = signal<readonly string[]>([]);
  readonly clickable = signal<readonly string[]>([]);
  readonly selectable = signal<readonly string[]>([]);
  readonly marks = signal<readonly Mark[]>([]);
  readonly held = signal<readonly string[]>([]);
  readonly inConflict = signal<readonly string[]>([]);
  readonly lit = signal<string | null>(null);
  readonly unsaved = signal<readonly string[]>([]);
  readonly invalid = signal<readonly string[]>([]);
  readonly interlockOverlay = signal(false);
  readonly interactive = signal(true);
  readonly legend = signal<TrackMapLegend>('path');
  readonly clicks: string[] = [];
}

describe('TrackMap', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const host = fixture.componentInstance;
    const update = async () => {
      for (let round = 0; round < 2; round += 1) {
        fixture.detectChanges();
        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve));
      }
    };
    const box = (nodeId: string) =>
      [...element.querySelectorAll<HTMLElement>('.box')].find(
        (candidate) => candidate.firstChild?.textContent?.trim() === nodeId,
      ) as HTMLElement;
    const block = (blockId: string) =>
      [...element.querySelectorAll<SVGGElement>('g.block')].find(
        (candidate) => candidate.querySelector('.label')?.textContent?.trim() === blockId,
      ) as SVGGElement;
    return { fixture, element, host, update, box, block };
  }

  it('should draw the boxes, the blocks, the junction points, and the areas', async () => {
    const { element } = await render();
    expect([...element.querySelectorAll('.box')].map((box) => box.textContent?.trim())).toEqual([
      'Y',
      'P1A',
      'P1B',
      'P2A',
      'P2B',
      'P3A',
      'P3B',
    ]);
    expect(element.querySelectorAll('g.block')).toHaveLength(14);
    expect(element.querySelectorAll('.junction')).toHaveLength(4);
    expect(
      [...element.querySelectorAll('.station')].map((station) => station.textContent?.trim()),
    ).toEqual(['S3', 'S2', 'S1']);
    expect(element.querySelector('.area.yard')?.textContent?.trim()).toBe('Yard area');
  });

  it('should give each block one tag with two arrows for two-way and one for one-way', async () => {
    const { block } = await render();
    for (const drawing of blocks) {
      expect(block(drawing.blockId).querySelectorAll('.tag')).toHaveLength(1);
    }
    expect(block('B1').querySelectorAll('.arrow')).toHaveLength(2);
    expect(block('B2').querySelectorAll('.arrow')).toHaveLength(2);
    expect(block('B3').querySelectorAll('.arrow')).toHaveLength(1);
  });

  it('should show a free block with no state class and one plain tag', async () => {
    const { block } = await render();
    const states = [
      'in-path',
      'clickable',
      'last',
      'held',
      'in-conflict',
      'lit',
      'unsaved',
      'invalid',
    ];
    expect(states.filter((state) => block('B5').classList.contains(state))).toEqual([]);
    expect(block('B5').querySelector('.ring')).toBeNull();
  });

  it('should light one block with a ring and mark unsaved and invalid blocks', async () => {
    const { host, update, block } = await render();
    host.lit.set('B7');
    host.unsaved.set(['B9']);
    host.invalid.set(['B11']);
    await update();
    expect(block('B7').classList).toContain('lit');
    expect(block('B7').querySelectorAll('.ring')).toHaveLength(1);
    expect(block('B7').querySelectorAll('.tag')).toHaveLength(1);
    expect(block('B9').classList).toContain('unsaved');
    expect(block('B11').classList).toContain('invalid');
    expect(block('B9').querySelector('.ring')).toBeNull();
    host.lit.set(null);
    await update();
    expect(block('B7').classList).not.toContain('lit');
  });

  it('should draw the interlock overlay only when it is on', async () => {
    const { host, update, element } = await render();
    expect(element.querySelector('.overlay')).toBeNull();
    host.interlockOverlay.set(true);
    await update();
    const classes = [...element.querySelectorAll('.overlay line')].map((line) =>
      line.getAttribute('class'),
    );
    expect(classes).toHaveLength(10);
    expect(new Set(classes)).toEqual(new Set(['group-0', 'group-1', 'group-2']));
  });

  it('should mark the path, the last node, and the clickable nodes', async () => {
    const { host, update, box, block } = await render();
    host.path.set(['Y', 'B1', 'P1A']);
    host.clickable.set(['B1', 'B3']);
    await update();
    expect(box('Y').classList).toContain('in-path');
    expect(box('P1A').classList).toContain('last');
    expect(box('P2A').classList).not.toContain('in-path');
    expect(block('B1').classList).toContain('in-path');
    expect(block('B1').classList).toContain('clickable');
    expect(block('B3').classList).toContain('clickable');
    expect(block('B4').classList).not.toContain('clickable');
  });

  it('should name each node and block and say whether a user can add it', async () => {
    const { element, host, update } = await render();
    host.path.set(['Y']);
    host.clickable.set(['B1', 'B2']);
    await update();
    const named = (name: string) => element.querySelector(`[aria-label="${name}"]`);
    expect(named('Track map')).not.toBeNull();
    expect(named('Yard Y')).not.toBeNull();
    expect(named('Platform P2B')).not.toBeNull();
    const description = (name: string) =>
      (named(name)?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' ');
    const instruction = 'If you can add it, press Enter or Space.';
    expect(description('Block B1')).toBe(`You can add it now. ${instruction}`);
    expect(description('Yard Y')).toBe(
      `Last node of the path. You cannot add it now. ${instruction}`,
    );
    expect(description('Platform P2B')).toBe(`You cannot add it now. ${instruction}`);
    const block = named('Block B1');
    expect(block?.getAttribute('tabindex')).toBe('0');
    expect(named('Junction point J1')?.getAttribute('tabindex')).not.toBe('0');
  });

  it('should send a click only for a clickable node and let it be clicked again', async () => {
    const { host, update, box, element } = await render();
    host.clickable.set(['Y', 'B1']);
    await update();
    const press = async (name: string) => {
      const target = element.querySelector(`[aria-label="${name}"]`) as HTMLElement;
      target.focus();
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await update();
    };
    await press('Yard Y');
    await press('Platform P1A');
    await press('Yard Y');
    await press('Block B1');
    expect(host.clicks).toEqual(['Y', 'Y', 'B1']);
    expect(box('Y').closest('[aria-label="Yard Y"]')?.hasAttribute('data-v-selected')).toBe(false);
    box('Y').click();
    await update();
    expect(host.clicks).toEqual(['Y', 'Y', 'B1', 'Y']);
  });

  it('should draw marks at one node as chips side by side', async () => {
    const { host, update, element } = await render();
    host.marks.set([
      { nodeId: 'P2A', label: 'V1' },
      { nodeId: 'Y', label: 'V3' },
      { nodeId: 'Y', label: 'V4' },
      { nodeId: 'B9', label: 'V2', fromNodeId: 'P3B', fraction: 0.5 },
    ]);
    await update();
    const group = (nodeId: string) =>
      element.querySelector<HTMLElement>(`.marks[data-node-id="${nodeId}"]`);
    const chips = (nodeId: string) =>
      [...(group(nodeId)?.querySelectorAll('.chip') ?? [])].map((chip) => chip.textContent?.trim());
    expect(chips('P2A')).toEqual(['V1']);
    expect(chips('Y')).toEqual(['V3', 'V4']);
    expect(chips('B9')).toEqual(['V2']);
    expect(element.querySelectorAll('.dot')).toHaveLength(1);
  });

  it('should keep the yard marks inside the yard area and a block mark beside its tag', async () => {
    const { host, update, element } = await render();
    host.marks.set([
      ...['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].map((label) => ({ nodeId: 'Y', label })),
      { nodeId: 'B4', label: 'V7', fromNodeId: 'P1B', fraction: 0.5 },
    ]);
    await update();
    const place = (nodeId: string) => {
      const host = element.querySelector(`.marks[data-node-id="${nodeId}"]`)
        ?.parentElement as HTMLElement;
      return host.style.transform;
    };
    const yardArea = areas.find((area) => area.kind === 'yard');
    const yardRow = markRow('Y', 6);
    expect(place('Y')).toBe(`translate(${yardRow.x}px, ${yardRow.y}px)`);
    expect(yardRow.x).toBeGreaterThan(yardArea?.x ?? Infinity);
    const blockRow = markRow('B4', 1);
    expect(place('B4')).toBe(`translate(${blockRow.x}px, ${blockRow.y}px)`);
  });

  it('should color the held nodes and the nodes in a conflict', async () => {
    const { host, update, box, block } = await render();
    host.held.set(['P2A', 'B5']);
    host.inConflict.set(['B9']);
    await update();
    expect(box('P2A').classList).toContain('held');
    expect(block('B5').classList).toContain('held');
    expect(block('B9').classList).toContain('in-conflict');
    expect(box('P1A').classList).not.toContain('held');
  });

  it('should keep the map out of the tab order when it is not interactive', async () => {
    const { element, host, update } = await render();
    host.interactive.set(false);
    host.legend.set('vehicles');
    await update();
    expect(element.querySelector('[aria-label="Yard Y"]')?.getAttribute('tabindex')).not.toBe('0');
    expect(element.querySelector('[aria-label="Block B1"]')?.getAttribute('tabindex')).not.toBe(
      '0',
    );
    expect(element.querySelector('.legend')?.textContent).toContain('Held node');
  });

  it('should send a click for a selectable block with no clickable style', async () => {
    const { host, update, block, element } = await render();
    host.selectable.set(['B3', 'B12']);
    host.legend.set('blocks');
    await update();
    expect(block('B3').classList).toContain('selectable');
    expect(block('B3').classList).not.toContain('clickable');
    expect(element.querySelector('[aria-label="Platform P1A"]')?.getAttribute('tabindex')).not.toBe(
      '0',
    );
    const target = element.querySelector('[aria-label="Block B12"]') as HTMLElement;
    expect(target.getAttribute('tabindex')).toBe('0');
    target.focus();
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await update();
    expect(host.clicks).toEqual(['B12']);
  });

  it('should describe the block states and show the block legend', async () => {
    const { host, update, element } = await render();
    host.selectable.set(['B9', 'B11']);
    host.unsaved.set(['B9']);
    host.invalid.set(['B11']);
    host.interlockOverlay.set(true);
    host.legend.set('blocks');
    await update();
    const description = (name: string) =>
      (element.querySelector(`[aria-label="${name}"]`)?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' ');
    const instruction = 'Press Enter or Space to edit its row.';
    expect(description('Block B9')).toBe(`Unsaved change. ${instruction}`);
    expect(description('Block B11')).toBe(`Not valid. ${instruction}`);
    const legend = [...element.querySelectorAll('.legend > span')].map((item) =>
      item.textContent?.trim(),
    );
    expect(legend).toEqual([
      'Row in focus',
      'Unsaved change',
      'Not valid',
      'Group 1',
      'Group 2',
      'Group 3',
      'Click a block to edit its row',
    ]);
    host.interlockOverlay.set(false);
    await update();
    expect(element.querySelector('.legend')?.textContent).not.toContain('Group 1');
  });
});

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Mark, TrackMap, type TrackMapMode } from './track-map';
import { boxes, mapWidth, markPoint } from './track-map-drawing';

@Component({
  imports: [TrackMap],
  template: `<app-track-map
    [path]="path()"
    [clickable]="clickable()"
    [marks]="marks()"
    [held]="held()"
    [inConflict]="inConflict()"
    [mode]="mode()"
    (nodeClick)="clicks.push($event)"
  />`,
})
class Host {
  readonly path = signal<readonly string[]>([]);
  readonly clickable = signal<readonly string[]>([]);
  readonly marks = signal<readonly Mark[]>([]);
  readonly held = signal<readonly string[]>([]);
  readonly inConflict = signal<readonly string[]>([]);
  readonly mode = signal<TrackMapMode>('path-builder');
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

  it('should draw the boxes, the blocks, the junction points, and the stations', async () => {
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
  });

  it('should give a two-way block two arrows and a one-way block one', async () => {
    const { block } = await render();
    expect(block('B1').querySelectorAll('.arrow')).toHaveLength(2);
    expect(block('B2').querySelectorAll('.arrow')).toHaveLength(2);
    expect(block('B3').querySelectorAll('.arrow')).toHaveLength(1);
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
    expect(group('P2A')?.classList).toContain('above');
    expect(group('B9')?.classList).not.toContain('above');
  });

  it('should keep the marks inside the map and off the marks of the next block', async () => {
    const { host, update, element } = await render();
    host.marks.set([
      ...['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].map((label) => ({ nodeId: 'Y', label })),
      ...['V7', 'V8', 'V9'].map((label) => ({ nodeId: 'P3A', label })),
      { nodeId: 'P2A', label: 'V10' },
    ]);
    await update();
    const group = (nodeId: string) =>
      element.querySelector<HTMLElement>(`.marks[data-node-id="${nodeId}"]`);
    const span = (nodeId: string) => {
      const chips = group(nodeId)?.querySelector<HTMLElement>('.chips');
      const left = markPoint(nodeId)[0] + Number.parseFloat(chips?.style.left ?? 'NaN');
      return [left, left + Number.parseFloat(chips?.style.width ?? 'NaN')];
    };
    const [yardLeft, yardRight] = span('Y');
    expect(yardLeft).toBeGreaterThanOrEqual(boxes[0].x);
    expect(yardRight).toBeLessThanOrEqual(mapWidth);
    expect(group('Y')?.classList).not.toContain('above');
    expect(span('P3A')[0]).toBeGreaterThanOrEqual(0);
    expect(span('P2A')).toEqual([710, 794]);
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

  it('should keep the map out of the tab order in playback', async () => {
    const { element, host, update } = await render();
    host.mode.set('playback');
    await update();
    expect(element.querySelector('[aria-label="Yard Y"]')?.getAttribute('tabindex')).not.toBe('0');
    expect(element.querySelector('[aria-label="Block B1"]')?.getAttribute('tabindex')).not.toBe(
      '0',
    );
    expect(element.querySelector('.legend')?.textContent).toContain('Held node');
  });
});

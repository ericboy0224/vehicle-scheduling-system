import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import {
  type Timeline,
  TimelineGateway,
  type VersionedTimeline,
} from '../../data-access/gateways/timeline-gateway';
import { PlaybackPage } from './playback-page';

const timeline: Timeline = {
  vehicles: [
    {
      vehicle_id: 'V2',
      occupancy_intervals: [
        { node_id: 'Y', start_s: 0, end_s: 29000, service_id: null },
        { node_id: 'B2', start_s: 29000, end_s: 29030, service_id: 201 },
        { node_id: 'P1B', start_s: 29030, end_s: 29090, service_id: 201 },
        { node_id: 'P1B', start_s: 29090, end_s: 86400, service_id: null },
      ],
      battery_levels: [
        { time_s: 0, level: 29 },
        { time_s: 29000, level: 28 },
      ],
    },
    {
      vehicle_id: 'V1',
      occupancy_intervals: [
        { node_id: 'Y', start_s: 0, end_s: 28800, service_id: null },
        { node_id: 'B1', start_s: 28800, end_s: 28830, service_id: 101 },
        { node_id: 'P1A', start_s: 28830, end_s: 28890, service_id: 101 },
        { node_id: 'P1A', start_s: 28890, end_s: 86400, service_id: null },
      ],
      battery_levels: [
        { time_s: 0, level: 80 },
        { time_s: 28800, level: 79 },
      ],
    },
  ],
  conflicts: [
    {
      kind: 'low_battery',
      message: 'V2 (#201) enters B2 with battery level 28 at 08:03:20.',
      service_ids: [201],
      vehicle_ids: ['V2'],
      node_ids: ['B2'],
      start_s: 29000,
      end_s: 29030,
      block_ids: [],
      level: 'error',
    },
  ],
};

class FakeTimelineGateway {
  version = 'a-0';
  readonly reads: { resolve: (timeline: Timeline) => void; reject: (error: unknown) => void }[] =
    [];

  read(): Promise<VersionedTimeline> {
    const version = this.version;
    return new Promise((resolve, reject) =>
      this.reads.push({ resolve: (timeline) => resolve({ timeline, version }), reject }),
    );
  }
}

describe('PlaybackPage', () => {
  let fixture: ComponentFixture<PlaybackPage>;
  let element: HTMLElement;
  let gateway: FakeTimelineGateway;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;
  let storeFrame: number | null;

  async function settle() {
    for (let round = 0; round < 3; round += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  async function answer(value = timeline) {
    gateway.reads.at(-1)?.resolve(value);
    await settle();
  }

  async function press(target: HTMLElement) {
    const before = nextFrame;
    target.click();
    storeFrame = nextFrame > before ? nextFrame - 1 : storeFrame;
    await settle();
  }

  async function runFrame(timeMs: number) {
    const callback = storeFrame === null ? undefined : frames.get(storeFrame);
    if (!callback || storeFrame === null) {
      throw new Error('The store has no frame');
    }
    frames.delete(storeFrame);
    const before = nextFrame;
    callback(timeMs);
    storeFrame = nextFrame > before ? nextFrame - 1 : null;
    await settle();
  }

  function looping(): boolean {
    return storeFrame !== null && frames.has(storeFrame);
  }

  function text(root: Element | null): string {
    if (!root) {
      return '';
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    while (walker.nextNode()) {
      parts.push(walker.currentNode.textContent ?? '');
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function rows(): string[] {
    return [...element.querySelectorAll('.vehicles tr.mat-mdc-row')].map(text);
  }

  function button(label: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
      text(candidate).includes(label),
    );
    if (!found) {
      throw new Error(`No button ${label}`);
    }
    return found;
  }

  function playbackTime(): string {
    return text(element.querySelector('.time span'));
  }

  async function start(hour: number, minute: number, second: number) {
    vi.setSystemTime(new Date(2026, 11, 18, hour, minute, second));
    fixture = TestBed.createComponent(PlaybackPage);
    element = fixture.nativeElement as HTMLElement;
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval'] });
    frames = new Map();
    nextFrame = 1;
    storeFrame = null;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(nextFrame, callback);
      return nextFrame++;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    gateway = new FakeTimelineGateway();
    version = signal<string | undefined>('a-0');
    connections = signal(0);
    TestBed.configureTestingModule({
      imports: [PlaybackPage],
      providers: [
        { provide: TimelineGateway, useValue: gateway },
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should open paused at the start of the range when now is outside it', async () => {
    await start(7, 0, 0);
    await answer();
    expect(playbackTime()).toBe('08:00:00');
    expect(text(element.querySelector('.range'))).toBe('08:00:00 08:04:50');
    expect(button('Play').disabled).toBe(false);
    expect(button('Jump to now').disabled).toBe(true);
    expect(text(button('Play'))).toBe('▶ Play');
    expect(text(element.querySelector('.vehicles .head'))).toBe('Vehicles 2 vehicles');
    expect(rows()).toEqual(['V1 Service #101 B1 79', 'V2 In yard Y 29']);
    expect(
      element.querySelector('.vehicles tr.mat-mdc-row:nth-child(2) .battery')?.classList,
    ).toContain('low');
  });

  it('should open at the current time when it is inside the range', async () => {
    await start(8, 0, 15);
    await answer();
    expect(playbackTime()).toBe('08:00:15');
    expect(button('Jump to now').disabled).toBe(false);
    expect(element.querySelector('.marks[data-node-id="B1"]')).not.toBeNull();
  });

  it('should move the playback time on each animation frame at the chosen speed', async () => {
    await start(7, 0, 0);
    await answer();
    await press(button('Play'));
    expect(text(button('Pause'))).toBe('❚❚ Pause');
    await runFrame(1100);
    expect(playbackTime()).toBe('08:00:06');
    const speed300 = [...element.querySelectorAll<HTMLElement>('mat-button-toggle button')].find(
      (candidate) => text(candidate) === '300x',
    );
    speed300?.click();
    await settle();
    await runFrame(1200);
    expect(playbackTime()).toBe('08:00:36');
    expect(rows()[0]).toBe('V1 Service #101 P1A 79');
    await press(button('Pause'));
    expect(looping()).toBe(false);
  });

  it('should move at most 0.25 real seconds in one long frame', async () => {
    await start(8, 4, 0);
    await answer();
    await press(button('Play'));
    await runFrame(1250);
    expect(playbackTime()).toBe('08:04:15');
    await runFrame(5000);
    expect(playbackTime()).toBe('08:04:30');
  });

  it('should stop at the end of the range and play again from the start', async () => {
    await start(8, 4, 0);
    await answer();
    await press(button('Play'));
    await runFrame(1250);
    await runFrame(1500);
    await runFrame(1750);
    expect(playbackTime()).toBe('08:04:45');
    await runFrame(2000);
    expect(playbackTime()).toBe('08:04:50');
    expect(text(button('Play'))).toBe('▶ Play');
    expect(looping()).toBe(false);
    await press(button('Play'));
    expect(playbackTime()).toBe('08:00:00');
    expect(looping()).toBe(true);
  });

  it('should stop the animation frame loop when the page is destroyed', async () => {
    await start(8, 0, 0);
    await answer();
    await press(button('Play'));
    expect(looping()).toBe(true);
    fixture.destroy();
    expect(looping()).toBe(false);
  });

  it('should name the page with a level one heading', async () => {
    await start(7, 0, 0);
    await answer();
    expect(text(element.querySelector('h1'))).toBe('Playback');
  });

  it('should play and pause with the Space key outside a button', async () => {
    await start(7, 0, 0);
    await answer();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await settle();
    expect(text(button('Pause'))).toBe('❚❚ Pause');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await settle();
    expect(text(button('Play'))).toBe('▶ Play');
    button('Jump to now').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await settle();
    expect(text(button('Play'))).toBe('▶ Play');
  });

  function pressSpace(target: Element, init: KeyboardEventInit = {}) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, ...init }));
  }

  it('should not play with the Space key on a speed toggle', async () => {
    await start(7, 0, 0);
    await answer();
    const toggle = element.querySelector('mat-button-toggle button');
    if (!toggle) {
      throw new Error('No speed toggle');
    }
    pressSpace(toggle);
    await settle();
    expect(text(button('Play'))).toBe('▶ Play');
  });

  it('should play with the Space key on the speed toggle that is already chosen', async () => {
    await start(7, 0, 0);
    await answer();
    const chosen = element.querySelector('.mat-button-toggle-checked button');
    if (!chosen) {
      throw new Error('No chosen speed');
    }
    pressSpace(chosen);
    await settle();
    expect(text(button('Pause'))).toBe('❚❚ Pause');
    expect(text(element.querySelector('.mat-button-toggle-checked'))).toBe('60x');
  });

  it('should play with the Space key on the slider thumb', async () => {
    await start(7, 0, 0);
    await answer();
    const thumb = element.querySelector('input[matSliderThumb]');
    if (!thumb) {
      throw new Error('No slider');
    }
    pressSpace(thumb);
    await settle();
    expect(text(button('Pause'))).toBe('❚❚ Pause');
  });

  it('should not play with the Space key and a modifier key', async () => {
    await start(7, 0, 0);
    await answer();
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
      pressSpace(document.body, { [modifier]: true });
      await settle();
      expect(text(button('Play'))).toBe('▶ Play');
    }
  });

  it('should not play with the Space key while a dialog or an overlay is open', async () => {
    await start(7, 0, 0);
    await answer();
    const pane = document.createElement('div');
    pane.className = 'cdk-overlay-pane';
    pane.append(document.createElement('div'));
    document.body.append(pane);
    pressSpace(document.body);
    pane.remove();
    await settle();
    expect(text(button('Play'))).toBe('▶ Play');
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    document.body.append(dialog);
    pressSpace(document.body);
    dialog.remove();
    await settle();
    expect(text(button('Play'))).toBe('▶ Play');
  });

  it('should not play with the Space key on a select, a tab, a menu item, or an editable element', async () => {
    await start(7, 0, 0);
    await answer();
    const targets: HTMLElement[] = ['combobox', 'tab', 'menuitem'].map((role) => {
      const target = document.createElement('div');
      target.setAttribute('role', role);
      return target;
    });
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    targets.push(editable, document.createElement('select'));
    for (const target of targets) {
      document.body.append(target);
      pressSpace(target);
      target.remove();
      await settle();
      expect(text(button('Play'))).toBe('▶ Play');
    }
  });

  it('should show a conflict banner and mark its node while the time is inside it', async () => {
    await start(8, 3, 30);
    await answer();
    expect(text(element.querySelector('.banner.conflict'))).toBe(
      'Low-battery conflict V2 (#201) enters B2 with battery level 28 at 08:03:20. 08:03:20 – 08:03:50',
    );
    expect(element.querySelector('g.block.in-conflict .label')?.textContent?.trim()).toBe('B2');
    expect(element.querySelector('.node-chip.in-conflict')?.textContent?.trim()).toBe('B2');
    expect(rows()).toEqual(['V1 Idle at P1A P1A 79', 'V2 Service #201 B2 28']);
    const slider = element.querySelector<HTMLInputElement>('input[matSliderThumb]');
    if (!slider) {
      throw new Error('No slider');
    }
    slider.value = '29100';
    slider.dispatchEvent(new Event('input'));
    await settle();
    expect(playbackTime()).toBe('08:04:50');
    expect(element.querySelector('.banner.conflict')).toBeNull();
  });

  async function seekTo(timeS: number) {
    const slider = element.querySelector<HTMLInputElement>('input[matSliderThumb]');
    if (!slider) {
      throw new Error('No slider');
    }
    slider.value = String(timeS);
    slider.dispatchEvent(new Event('input'));
    await settle();
  }

  const idleHoldConflict = {
    kind: 'occupancy' as const,
    message: 'V1 (waits after #101) and V3 (waits after #301) are at P1A at the same time.',
    service_ids: [101, 301],
    vehicle_ids: ['V1', 'V3'],
    node_ids: ['P1A'],
    start_s: 30000,
    end_s: 86400,
    block_ids: [],
    level: 'error' as const,
  };

  it('should show one summary line above the map when the schedule has conflicts', async () => {
    await start(7, 0, 0);
    await answer({ ...timeline, conflicts: [...timeline.conflicts, idleHoldConflict] });
    const summary = element.querySelector('.banner.summary');
    expect(text(summary)).toBe('This schedule has 2 conflicts.');
    expect(element.querySelectorAll('.banner.summary')).toHaveLength(1);
    expect(summary?.compareDocumentPosition(element.querySelector('.map-card') as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('should show a yellow summary line for a warning', async () => {
    await start(7, 0, 0);
    await answer({
      ...timeline,
      conflicts: [
        {
          ...idleHoldConflict,
          kind: 'yard_return',
          level: 'warning',
          message: 'V1 ends the day at P1A at 08:01:30, not in the yard.',
        },
      ],
    });
    const summary = element.querySelector('.banner.summary');
    expect(text(summary)).toBe('This schedule has 1 warning.');
    expect(summary?.classList).toContain('warning');
  });

  const nodeWarning = {
    ...idleHoldConflict,
    kind: 'yard_return' as const,
    level: 'warning' as const,
    service_ids: [101],
    vehicle_ids: ['V1'],
    message: 'V1 ends the day at P1A at 08:20:00, not in the yard.',
  };

  it('should mark the node of a warning in yellow', async () => {
    await start(9, 0, 0);
    await answer({ ...timeline, conflicts: [nodeWarning] });
    expect(element.querySelector('.box.in-warning')?.textContent?.trim()).toBe('P1A');
    expect(element.querySelector('.box.in-conflict')).toBeNull();
    expect(element.querySelector('.node-chip.in-warning')?.textContent?.trim()).toBe('P1A');
  });

  it('should mark a node in red when it has an error and a warning', async () => {
    await start(9, 0, 0);
    await answer({ ...timeline, conflicts: [nodeWarning, idleHoldConflict] });
    expect(element.querySelector('.box.in-conflict')?.textContent?.trim()).toBe('P1A');
    expect(element.querySelector('.box.in-warning')).toBeNull();
    expect(element.querySelector('.node-chip.in-conflict')?.textContent?.trim()).toBe('P1A');
  });

  it('should show no summary line when the schedule has no conflicts', async () => {
    await start(7, 0, 0);
    await answer({ ...timeline, conflicts: [] });
    expect(element.querySelector('.banner.summary')).toBeNull();
  });

  it('should stretch the range to 23:59:59 for a conflict after the last service', async () => {
    await start(7, 0, 0);
    await answer({ ...timeline, conflicts: [idleHoldConflict] });
    expect(text(element.querySelector('.range'))).toBe('08:00:00 23:59:59');
    await seekTo(86399);
    expect(playbackTime()).toBe('23:59:59');
    expect(text(element.querySelector('.banner.conflict b'))).toBe('Occupancy conflict');
  });

  it('should show Schedule changed on a new version and keep the time after Reload', async () => {
    await start(8, 0, 15);
    await answer();
    expect(element.querySelector('.banner.changed')).toBeNull();
    version.set('a-1');
    await settle();
    expect(text(element.querySelector('.banner.changed'))).toBe(
      'Schedule changed Playback still shows the schedule from when you opened it. Reload',
    );
    expect(gateway.reads).toHaveLength(1);
    gateway.version = 'a-1';
    button('Reload').click();
    await settle();
    expect(gateway.reads).toHaveLength(2);
    await answer();
    expect(element.querySelector('.banner.changed')).toBeNull();
    expect(playbackTime()).toBe('08:00:15');
  });

  it('should show No services to play and disable the controls for an empty schedule', async () => {
    await start(8, 0, 0);
    await answer({ vehicles: [], conflicts: [] });
    expect(text(element.querySelector('.empty'))).toBe(
      'No services to play Add a service in the Schedule Editor first.',
    );
    expect(button('Play').disabled).toBe(true);
    expect(button('Jump to now').disabled).toBe(true);
    expect(playbackTime()).toBe('--:--:--');
    expect(element.querySelector('.vehicles')).toBeNull();
  });

  const charging: Timeline = {
    vehicles: [
      {
        vehicle_id: 'V1',
        occupancy_intervals: [
          { node_id: 'Y', start_s: 0, end_s: 28800, service_id: null },
          { node_id: 'B1', start_s: 28800, end_s: 28830, service_id: 101 },
          { node_id: 'P1A', start_s: 28830, end_s: 28860, service_id: 101 },
          { node_id: 'B1', start_s: 28860, end_s: 28890, service_id: 101 },
          { node_id: 'Y', start_s: 28890, end_s: 29000, service_id: null },
          { node_id: 'B1', start_s: 29000, end_s: 29030, service_id: 102 },
          { node_id: 'P1A', start_s: 29030, end_s: 29090, service_id: 102 },
          { node_id: 'P1A', start_s: 29090, end_s: 86400, service_id: null },
        ],
        battery_levels: [
          { time_s: 0, level: 80 },
          { time_s: 28800, level: 79 },
          { time_s: 28860, level: 78 },
          { time_s: 28902, level: 79 },
          { time_s: 28914, level: 80 },
          { time_s: 29000, level: 79 },
        ],
      },
    ],
    conflicts: [],
  };

  it('should show In yard, charging while a vehicle gains battery level in the yard', async () => {
    await start(7, 0, 0);
    await answer(charging);
    await seekTo(28895);
    expect(rows()).toEqual(['V1 In yard, charging Y 78']);
    await seekTo(28950);
    expect(rows()).toEqual(['V1 In yard Y 80']);
  });

  it('should show the battery level of the next interval at an interval end', async () => {
    await start(7, 0, 0);
    await answer(charging);
    await seekTo(28830);
    expect(rows()).toEqual(['V1 Service #101 P1A 79']);
    await seekTo(28914);
    expect(rows()).toEqual(['V1 In yard Y 80']);
    await seekTo(29000);
    expect(rows()).toEqual(['V1 Service #102 B1 79']);
  });

  it('should show the error and load again when a Reload fails', async () => {
    await start(8, 0, 15);
    await answer();
    await seekTo(28920);
    version.set('a-1');
    await settle();
    button('Reload').click();
    await settle();
    gateway.reads[1].reject(new Error('down'));
    await settle();
    expect(text(element.querySelector('.load-failure'))).toBe(
      'The backend does not answer. The timeline cannot load. Try again',
    );
    gateway.version = 'a-1';
    button('Try again').click();
    await settle();
    expect(gateway.reads).toHaveLength(3);
    await answer();
    expect(element.querySelector('.load-failure')).toBeNull();
    expect(element.querySelector('.banner.changed')).toBeNull();
    expect(rows()).toHaveLength(2);
    expect(playbackTime()).toBe('08:02:00');
  });

  it('should load the timeline again by itself when the schedule events connect again', async () => {
    await start(8, 0, 0);
    gateway.reads[0].reject(new Error('down'));
    await settle();
    expect(element.querySelector('.load-failure')).not.toBeNull();
    connections.set(1);
    await settle();
    expect(gateway.reads).toHaveLength(2);
    await answer();
    expect(element.querySelector('.load-failure')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it('should show an error with Try again when the timeline cannot load', async () => {
    await start(8, 0, 0);
    gateway.reads[0].reject(new Error('down'));
    await settle();
    expect(text(element.querySelector('.load-failure'))).toBe(
      'The backend does not answer. The timeline cannot load. Try again',
    );
    button('Try again').click();
    await settle();
    expect(gateway.reads).toHaveLength(2);
    await answer();
    expect(element.querySelector('.load-failure')).toBeNull();
    expect(rows()).toHaveLength(2);
  });
});

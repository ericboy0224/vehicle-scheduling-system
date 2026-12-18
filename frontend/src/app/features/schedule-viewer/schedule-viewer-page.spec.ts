import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { ConflictsGateway } from '../../data-access/gateways/conflicts-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { ServicesGateway } from '../../data-access/gateways/services-gateway';
import {
  eight,
  FakeConflictsGateway,
  FakeServicesGateway,
  lowBattery,
  occupancy,
  services,
  timed,
} from './schedule-viewer-fixtures';
import { ScheduleViewerPage } from './schedule-viewer-page';
import { nowIntervalMs } from './schedule-viewer-store';

describe('ScheduleViewerPage', () => {
  let fixture: ComponentFixture<ScheduleViewerPage>;
  let element: HTMLElement;
  let gateway: FakeServicesGateway;
  let conflicts: FakeConflictsGateway;
  let version: WritableSignal<string | undefined>;

  async function settle() {
    for (let round = 0; round < 3; round += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  async function answer(list = services) {
    gateway.reads.at(-1)?.resolve(list);
    await settle();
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

  function rows(selector = '.card > table > tbody > tr'): string[] {
    return Array.from(element.querySelectorAll<HTMLTableRowElement>(selector)).map(text);
  }

  function bar(serviceId: number): HTMLButtonElement {
    const found = Array.from(element.querySelectorAll<HTMLButtonElement>('button.bar')).find(
      (candidate) => text(candidate).startsWith(`#${serviceId} `),
    );
    if (!found) {
      throw new Error(`No bar for service ${serviceId}`);
    }
    return found;
  }

  async function click(target: HTMLElement) {
    target.click();
    await settle();
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval'] });
    vi.setSystemTime(new Date(2026, 11, 18, 8, 12, 0));
    gateway = new FakeServicesGateway();
    conflicts = new FakeConflictsGateway();
    version = signal<string | undefined>('a-0');
    TestBed.configureTestingModule({
      imports: [ScheduleViewerPage],
      providers: [
        provideRouter([]),
        { provide: ServicesGateway, useValue: gateway },
        { provide: ConflictsGateway, useValue: conflicts },
        { provide: ScheduleEventsGateway, useValue: { version } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    fixture = TestBed.createComponent(ScheduleViewerPage);
    element = fixture.nativeElement as HTMLElement;
    await settle();
  });

  afterEach(() => vi.useRealTimers());

  it('05 should show placeholder rows while the schedule loads', async () => {
    expect(element.querySelectorAll('tr.placeholder')).toHaveLength(4);
    await answer();
    expect(element.querySelectorAll('tr.placeholder')).toHaveLength(0);
  });

  it('01 should show the summary, the chart, and the stops by vehicle', async () => {
    await answer();
    expect(text(element.querySelector('h1'))).toBe('Schedule Viewer');
    expect(element.querySelector('a[href="/schedule-editor"]')?.textContent?.trim()).toBe(
      'Open in Schedule Editor',
    );
    expect(Array.from(element.querySelectorAll('.stat')).map(text)).toEqual([
      'Vehicles 2',
      'Services 4',
      'Schedule span 08:00:00 – 08:23:30',
    ]);
    expect(text(element.querySelector('.gantt-head'))).toBe(
      'Services by vehicle (read-only) 08:00 – 08:25 · click a bar to inspect stops',
    );
    expect(Array.from(element.querySelectorAll('.lane-label')).map(text)).toEqual([
      'V1 (3)',
      'V2 (1)',
    ]);
    expect(bar(102).style.left).toBe('24%');
    expect(bar(102).style.width).toBe('22%');
    expect(text(element.querySelector('.yard-gap'))).toBe('Yard 8m 30s');
    expect(rows()).toEqual([
      'V1 · 3 services',
      '101 Y P1A P2A P3A 5 blocks 08:00:00 08:05:30 5m 30s ▾',
      '102 P3A P2B P1A Y 5 blocks 08:06:00 08:11:30 5m 30s ▾',
      '103 Y P1A P2A 3 blocks 08:20:00 08:23:30 3m 30s ▾',
      'V2 · 1 service',
      '201 Y P1B P2A P3B 5 blocks 08:03:00 08:08:30 5m 30s ▾',
    ]);
  });

  it('02 should open the stops of a service in its row from a bar or a row', async () => {
    await answer();
    await click(bar(101));
    expect(bar(101).classList).toContain('open');
    expect(bar(101).getAttribute('aria-pressed')).toBe('true');
    const row = element.querySelectorAll<HTMLTableRowElement>('tr.service')[3];
    await click(row);
    const details = Array.from(element.querySelectorAll('tr.detail-row'));
    expect(details).toHaveLength(2);
    expect(text(details[0].querySelector('.detail-head'))).toBe(
      'Service 101 · V1 · 9 path nodes (5 blocks, 3 platforms) Computed from start time 08:00:00',
    );
    expect(rows('tr.detail-row tbody tr').slice(0, 3)).toEqual([
      '0 Y Yard — 08:00:00',
      '1 B1 Block · 30 s 08:00:00 08:00:30',
      '2 P1A Stop 60 s 08:00:30 08:01:30',
    ]);
    expect(rows('tr.detail-row tbody tr')[8]).toBe('8 P3A Stop 60 s 08:04:30 08:05:30');
    expect(text(details[1].querySelector('.detail-head b'))).toContain('Service 201');
    await click(bar(101));
    expect(element.querySelectorAll('tr.detail-row')).toHaveLength(1);
  });

  it('03 should switch the stop table to the view by station', async () => {
    await answer();
    const toggle = Array.from(
      element.querySelectorAll<HTMLButtonElement>('mat-button-toggle button'),
    ).find((candidate) => text(candidate) === 'By station') as HTMLButtonElement;
    await click(toggle);
    expect(rows().slice(0, 3)).toEqual([
      'Station S1 · 4 stops',
      'P1A 08:00:30 08:01:30 60 s 101 V1 Y → P3A',
      'P1B 08:03:30 08:04:30 60 s 201 V2 Y → P3B',
    ]);
    expect(rows()).toContain('Station S3 · 3 stops');
    expect(element.querySelectorAll('button.bar')).toHaveLength(4);
  });

  it('05 should show the empty state with a link to the Schedule Editor', async () => {
    await answer([]);
    expect(text(element.querySelector('.empty'))).toBe(
      'No services yet. Create services in the Schedule Editor to see the schedule here. Go to Schedule Editor',
    );
    expect(element.querySelector('.gantt')).toBeNull();
  });

  it('05 should show the load error and load again on Try again', async () => {
    gateway.reads[0].reject(new Error('down'));
    await settle();
    expect(text(element.querySelector('[role="alert"]'))).toBe(
      'The backend does not answer. The schedule cannot load. Try again',
    );
    await click(element.querySelector('[role="alert"] button') as HTMLButtonElement);
    await answer();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(element.querySelectorAll('button.bar')).toHaveLength(4);
  });

  it('should draw the current time line with a transform', async () => {
    await answer();
    const now = element.querySelector<HTMLElement>('.now');
    expect(now?.style.transform).toBe('translateX(48%)');
    expect(text(element.querySelector('.now-tag'))).toBe('Now 08:12');
  });

  it('should show no line and a note when the current time is outside the chart', async () => {
    vi.setSystemTime(new Date(2026, 11, 18, 7, 12, 0));
    fixture = TestBed.createComponent(ScheduleViewerPage);
    element = fixture.nativeElement as HTMLElement;
    await settle();
    await answer();
    expect(element.querySelector('.now')).toBeNull();
    expect(text(element.querySelector('.gantt-head span'))).toBe(
      '08:00 – 08:25 · Now 07:12, before the first service',
    );
  });

  it('should keep the old data during a read and keep the bars of unchanged services', async () => {
    await answer();
    const before = [101, 102, 201, 103].map(bar);
    gateway.version = 'a-1';
    version.set('a-1');
    await settle();
    expect(gateway.reads).toHaveLength(2);
    expect(element.querySelectorAll('tr.placeholder')).toHaveLength(0);
    expect(element.querySelectorAll('button.bar')).toHaveLength(4);
    await answer(
      structuredClone([
        ...services.filter((service) => service.service_id !== 103),
        timed(103, 'V1', eight + 1080, ['Y', 'B1', 'P1A', 'B3', 'B5', 'P2A']),
      ]),
    );
    const after = [101, 102, 201, 103].map(bar);
    expect(after.every((element, index) => element === before[index])).toBe(true);
    expect(bar(103).style.left).toBe('72%');
  });

  it('should show no conflict banner and no marks when the schedule has no conflicts', async () => {
    await answer();
    conflicts.reads[0].resolve([]);
    await settle();
    expect(element.querySelector('.conflict-banner')).toBeNull();
    expect(element.querySelectorAll('button.bar.conflict')).toHaveLength(0);
  });

  it('should list each conflict in a red banner and mark the bars of its services', async () => {
    await answer();
    conflicts.reads[0].resolve([occupancy, lowBattery]);
    await settle();
    const banner = element.querySelector('.conflict-banner');
    expect(banner?.getAttribute('role')).toBe('alert');
    expect(Array.from(banner?.children ?? []).map(text)).toEqual([
      '2 conflicts in the schedule',
      `Occupancy conflict: ${occupancy.message}`,
      `Low-battery conflict: ${lowBattery.message}`,
      'Fix them in the Schedule Editor.',
    ]);
    expect(
      Array.from(element.querySelectorAll('button.bar.conflict')).map((found) => text(found)),
    ).toEqual(['⚠ #103 Y → P2A', '⚠ #201 Y → P3B']);
    expect(bar(101).classList).not.toContain('conflict');
    expect(element.querySelector('button.bar.conflict')?.getAttribute('aria-label')).toBe(
      'Service 103 of V1, 08:20:00 to 08:23:30, has a conflict, stops closed',
    );
  });

  it('should read the conflicts again on a schedule event', async () => {
    await answer();
    conflicts.reads[0].resolve([lowBattery]);
    await settle();
    expect(text(element.querySelector('.conflict-count'))).toBe('1 conflict in the schedule');
    gateway.version = 'a-1';
    version.set('a-1');
    await settle();
    await answer([...services]);
    expect(conflicts.reads).toHaveLength(2);
    expect(element.querySelector('.conflict-banner')).not.toBeNull();
    conflicts.reads[1].resolve([]);
    await settle();
    expect(element.querySelector('.conflict-banner')).toBeNull();
  });

  it('should show an error block and no stale banner when the conflicts cannot load', async () => {
    await answer();
    conflicts.reads[0].resolve([occupancy]);
    await settle();
    expect(element.querySelector('.conflict-banner')).not.toBeNull();
    gateway.version = 'a-1';
    version.set('a-1');
    await settle();
    await answer([...services]);
    conflicts.reads[1].reject(new Error('down'));
    await settle();
    const failures = Array.from(element.querySelectorAll('.load-failure'));
    expect(failures.map(text)).toEqual([
      'The backend does not answer. The conflicts cannot load. Try again',
    ]);
    expect(element.querySelector('.conflict-banner')).toBeNull();
    expect(element.querySelectorAll('button.bar.conflict')).toHaveLength(0);
    await click(failures[0].querySelector<HTMLButtonElement>('button') as HTMLButtonElement);
    expect(conflicts.reads).toHaveLength(3);
    conflicts.reads[2].resolve([lowBattery]);
    await settle();
    expect(element.querySelector('.load-failure')).toBeNull();
    expect(text(element.querySelector('.conflict-count'))).toBe('1 conflict in the schedule');
  });

  it('should move the current time line without redrawing the bars', async () => {
    await answer();
    const store = fixture.componentInstance.store;
    const lanes = store.lanes();
    const before = Array.from(element.querySelectorAll('button.bar'));
    vi.advanceTimersByTime(nowIntervalMs);
    await settle();
    expect(element.querySelector<HTMLElement>('.now')?.style.transform).toBe('translateX(50%)');
    expect(store.lanes()).toBe(lanes);
    const after = Array.from(element.querySelectorAll('button.bar'));
    expect(after.every((element, index) => element === before[index])).toBe(true);
  });
});

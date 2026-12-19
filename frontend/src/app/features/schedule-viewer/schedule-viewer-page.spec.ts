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
import { nowIntervalMs } from '../../shared/gantt-chart/gantt-chart-state';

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
      (candidate) => candidate.getAttribute('aria-label')?.startsWith(`#${serviceId} `),
    );
    if (!found) {
      throw new Error(`No bar for service ${serviceId}`);
    }
    return found;
  }

  function fill(serviceId: number): HTMLElement {
    return bar(serviceId).querySelector('.fill') as HTMLElement;
  }

  function tooltip(target: HTMLElement): string {
    target.dispatchEvent(new FocusEvent('focus'));
    target.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    const id = target.getAttribute('aria-describedby') ?? '';
    return document.getElementById(id)?.textContent ?? '';
  }

  async function click(target: HTMLElement) {
    target.click();
    await settle();
  }

  function button(label: string): HTMLButtonElement {
    const found = Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(
      (candidate) => text(candidate) === label,
    );
    if (!found) {
      throw new Error(`No button ${label}`);
    }
    return found;
  }

  function scroller(): HTMLElement {
    return element.querySelector('.scroller') as HTMLElement;
  }

  async function showWidth(width: number) {
    Object.defineProperty(scroller(), 'clientWidth', { configurable: true, value: width + 76 });
    Object.defineProperty(element.querySelector('.corner'), 'offsetWidth', {
      configurable: true,
      value: 76,
    });
    window.dispatchEvent(new Event('resize'));
    await settle();
  }

  async function scrollTo(left: number) {
    scroller().scrollLeft = left;
    scroller().dispatchEvent(new Event('scroll'));
    await settle();
  }

  async function pointer(type: string, target: EventTarget, clientX: number) {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, pointerId: 1 }));
    await settle();
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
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
    expect(text(element.querySelector('.stats-line'))).toBe(
      '2 vehicles · 4 services · 08:00:00 – 08:23:30',
    );
    expect(text(element.querySelector('.toolbar'))).toBe(
      'Services by vehicle Time scale 30 min 15 min 5 min Following now',
    );
    expect(Array.from(element.querySelectorAll('.lane-label')).map(text)).toEqual([
      'V1 (3)',
      'V2 (1)',
    ]);
    expect(bar(102).style.left).toBe('36px');
    expect(bar(102).style.width).toBe('33px');
    expect(text(bar(102))).toBe('');
    expect(tooltip(bar(102))).toBe('#102 P3A → Y · V1 · 08:06:00 – 08:11:30 · 5m 30s');
    expect(text(element.querySelector('.outside-label'))).toBe('#102');
    expect(text(element.querySelector('.yard-gap'))).toBe('');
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
    expect(now?.style.transform).toBe('translateX(72px)');
    expect(text(element.querySelector('.now-tag'))).toBe('Now 08:12');
  });

  it('should draw the current time line under the bars and keep the Now tag over the ticks', async () => {
    await answer();
    const zIndex = (selector: string) =>
      Number(getComputedStyle(element.querySelector(selector) as HTMLElement).zIndex);
    expect(text(element.querySelector('.current-time-line-layer'))).toBe('');
    expect(zIndex('.current-time-line-layer')).toBeLessThan(zIndex('button.bar'));
    expect(zIndex('.current-time-line-layer')).toBeLessThan(zIndex('.yard-gap'));
    expect(zIndex('.now-tag-layer')).toBeGreaterThan(zIndex('.axis'));
    await click(button('15 min'));
    const covered = Array.from(element.querySelectorAll('.tick'))
      .filter((tick) => tick.classList.contains('covered'))
      .map(text);
    expect(covered).toEqual(['08:15']);
  });

  it('should show no line and a note when the current time is outside the chart', async () => {
    vi.setSystemTime(new Date(2026, 11, 18, 7, 12, 0));
    fixture = TestBed.createComponent(ScheduleViewerPage);
    element = fixture.nativeElement as HTMLElement;
    await settle();
    await answer();
    expect(element.querySelector('.now')).toBeNull();
    expect(button('Now').disabled).toBe(true);
    expect(text(element.querySelector('.status'))).toBe('Now 07:12 is before the first service.');
    await showWidth(100);
    expect(scroller().scrollLeft).toBe(0);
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
    expect(bar(103).style.left).toBe('108px');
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
    await click(button('5 min'));
    expect(
      Array.from(element.querySelectorAll('button.bar.conflict')).map((found) => text(found)),
    ).toEqual(['#103 Y → P2A', '#201 Y → P3B']);
    expect(
      Array.from(element.querySelectorAll<HTMLElement>('.track .conflict-mark')).map(
        (mark) => `${text(mark)} ${mark.style.left}`,
      ),
    ).toEqual(['! 652.5px', '! 172.5px']);
    expect(element.querySelectorAll('app-overview-strip .conflict-mark')).toHaveLength(2);
    expect(bar(101).classList).not.toContain('conflict');
    expect(element.querySelector('button.bar.conflict')?.getAttribute('aria-label')).toBe(
      '#103 Y → P2A, V1, 08:20:00 to 08:23:30, has a conflict',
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
    const before = Array.from(element.querySelectorAll('button.bar'));
    vi.advanceTimersByTime(nowIntervalMs);
    await settle();
    expect(element.querySelector<HTMLElement>('.now')?.style.transform).toBe('translateX(75px)');
    const after = Array.from(element.querySelectorAll('button.bar'));
    expect(after.every((element, index) => element === before[index])).toBe(true);
  });

  it('should show the full service ID and ends at the 5 min zoom step', async () => {
    await answer();
    await click(button('5 min'));
    expect(text(bar(101))).toBe('#101 Y → P3A');
    expect(bar(101).style.width).toBe('165px');
    expect(text(element.querySelector('.yard-gap'))).toBe('Yard 8m 30s');
    expect(Array.from(element.querySelectorAll('.tick')).map(text)).toEqual([
      '08:05',
      '08:10',
      '08:15',
      '08:20',
      '08:25',
    ]);
    await showWidth(400);
    await scrollTo(280);
    expect(Array.from(element.querySelectorAll('.tick:not(.edge)')).map(text)).toEqual([
      '08:10',
      '08:15',
      '08:20',
    ]);
  });

  it('should fit the label of a bar or a yard gap at an edge to its visible part', async () => {
    await answer();
    await click(button('5 min'));
    await showWidth(100);
    await scrollTo(100);
    expect([text(bar(101)), fill(101).style.paddingLeft]).toEqual(['#101', '106px']);
    expect([text(bar(201)), fill(201).style.paddingLeft, fill(201).style.paddingRight]).toEqual([
      '#201 Y → P3B',
      '16px',
      '61px',
    ]);
    expect(text(element.querySelector('.yard-gap'))).toBe('');
    await scrollTo(400);
    expect(text(element.querySelector('.yard-gap'))).toBe('Yard 8m 30s');
    expect(text(bar(101))).toBe('');
  });

  it('should follow now, stop on a manual scroll, and follow again on Now', async () => {
    await answer();
    await click(button('5 min'));
    await showWidth(100);
    expect(scroller().scrollLeft).toBe(335);
    expect(button('Following now').getAttribute('aria-pressed')).toBe('true');
    await scrollTo(335);
    expect(text(element.querySelector('.status'))).toBe('');
    await scrollTo(600);
    expect(text(element.querySelector('.status'))).toBe(
      'Follow-now is off. Select Now to go back.',
    );
    vi.advanceTimersByTime(nowIntervalMs);
    await settle();
    expect(scroller().scrollLeft).toBe(600);
    await click(button('◀ Now 08:12'));
    expect(scroller().scrollLeft).toBe(350);
    expect(text(element.querySelector('.status'))).toBe('');
    await scrollTo(0);
    expect(button('Now 08:12 ▶').getAttribute('aria-pressed')).toBe('false');
  });

  it('should keep the scroll position after a schedule event', async () => {
    await answer();
    await click(button('5 min'));
    await showWidth(100);
    await scrollTo(500);
    gateway.version = 'a-1';
    version.set('a-1');
    await settle();
    await answer([...services, timed(301, 'V3', eight - 1200, ['Y', 'B1', 'P1A'])]);
    expect(scroller().scrollLeft).toBe(1400);
    expect(text(element.querySelector('.status'))).toBe(
      'Follow-now is off. Select Now to go back.',
    );
  });

  it('should scroll the chart when the user drags the visible window of the overview strip', async () => {
    await answer();
    await click(button('5 min'));
    await showWidth(100);
    const strip = element.querySelector('.strip') as HTMLElement;
    strip.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect;
    const visible = element.querySelector<HTMLElement>('.visible-window');
    expect(visible?.style.left).toMatch(/^37\.22/);
    const capture = vi.spyOn(strip, 'setPointerCapture');
    await pointer('pointerdown', strip, 400);
    expect(capture).toHaveBeenCalledWith(1);
    expect(scroller().scrollLeft).toBe(335);
    await pointer('pointermove', strip, 500);
    expect(scroller().scrollLeft).toBe(425);
    expect(visible?.style.left).toMatch(/^47\.22/);
    expect(text(element.querySelector('.status'))).toBe(
      'Follow-now is off. Select Now to go back.',
    );
    await pointer('pointerup', strip, 500);
    await pointer('pointermove', strip, 900);
    expect(scroller().scrollLeft).toBe(425);
    await pointer('pointerdown', strip, 100);
    expect(scroller().scrollLeft).toBe(40);
  });

  it('should start the name of each bar with its visible text', async () => {
    await answer();
    for (const zoom of ['30 min', '15 min', '5 min']) {
      await click(button(zoom));
      for (const serviceId of [101, 102, 201, 103]) {
        const name = bar(serviceId).getAttribute('aria-label') ?? '';
        expect(name.startsWith(text(bar(serviceId)))).toBe(true);
        expect(name).not.toContain('stops');
      }
    }
  });

  it('should give the Now button a fixed name and announce the follow-now state', async () => {
    await answer();
    await click(button('5 min'));
    await showWidth(100);
    const now = element.querySelector<HTMLButtonElement>('button.now-button');
    const status = element.querySelector('.status');
    expect([now?.getAttribute('aria-label'), now?.getAttribute('aria-pressed')]).toEqual([
      'Follow now',
      'true',
    ]);
    expect(status?.getAttribute('role')).toBe('status');
    await scrollTo(600);
    expect([now?.getAttribute('aria-label'), now?.getAttribute('aria-pressed')]).toEqual([
      'Follow now',
      'false',
    ]);
    expect(element.querySelector('.status')).toBe(status);
    expect(text(status)).toBe('Follow-now is off. Select Now to go back.');
  });

  it('should keep a focused bar clear of the sticky vehicle column and time axis', async () => {
    await answer();
    const style = getComputedStyle(scroller());
    expect(style.getPropertyValue('scroll-padding-left')).toBe('76px');
    expect(style.getPropertyValue('scroll-padding-top')).toBe('21px');
  });

  it('should end a drag of the overview strip on a cancel or a lost pointer capture', async () => {
    await answer();
    await click(button('5 min'));
    await showWidth(100);
    const strip = element.querySelector('.strip') as HTMLElement;
    strip.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect;
    for (const end of ['pointercancel', 'lostpointercapture']) {
      await pointer('pointerdown', strip, 400);
      expect(scroller().scrollLeft).toBe(335);
      await pointer(end, strip, 400);
      await pointer('pointermove', strip, 900);
      expect(scroller().scrollLeft).toBe(335);
    }
  });
});

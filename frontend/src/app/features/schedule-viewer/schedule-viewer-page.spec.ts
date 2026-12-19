import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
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
  yardReturn,
} from './schedule-viewer-fixtures';
import { ScheduleViewerPage } from './schedule-viewer-page';
import { nowIntervalMs } from '../../shared/gantt-chart/gantt-chart-state';

describe('ScheduleViewerPage', () => {
  let fixture: ComponentFixture<ScheduleViewerPage>;
  let element: HTMLElement;
  let gateway: FakeServicesGateway;
  let conflicts: FakeConflictsGateway;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;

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

  function card(): HTMLElement | null {
    return element.querySelector('app-gantt-chart app-bar-card');
  }

  function selectedBars(): string[] {
    return Array.from(element.querySelectorAll<HTMLElement>('button.bar.selected')).map(
      (found) => found.dataset['key'] ?? '',
    );
  }

  function serviceRow(serviceId: number): HTMLElement {
    return element.querySelector(`tr.service[data-service="${serviceId}"]`) as HTMLElement;
  }

  function checkedZoom(): string {
    return text(
      element.querySelector('app-gantt-chart mat-button-toggle.mat-button-toggle-checked'),
    );
  }

  function matchMedia(query: string) {
    window.matchMedia = ((asked: string) => ({ matches: asked === query })) as never;
  }

  async function key(target: HTMLElement, name: string) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    await settle();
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

  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    scrollIntoView = vi.fn();
    Object.assign(Element.prototype, { scrollIntoView });
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 11, 18, 8, 12, 0));
    gateway = new FakeServicesGateway();
    conflicts = new FakeConflictsGateway();
    version = signal<string | undefined>('a-0');
    connections = signal(0);
    TestBed.configureTestingModule({
      imports: [ScheduleViewerPage],
      providers: [
        provideRouter([]),
        { provide: ServicesGateway, useValue: gateway },
        { provide: ConflictsGateway, useValue: conflicts },
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    fixture = TestBed.createComponent(ScheduleViewerPage);
    element = fixture.nativeElement as HTMLElement;
    await settle();
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(window, 'matchMedia');
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('05 should name the ends of each service for a narrow screen', async () => {
    await answer();
    expect(Array.from(element.querySelectorAll('td.path .narrow')).map(text)).toEqual([
      'Y → P3A',
      'P3A → Y',
      'Y → P2A',
      'Y → P3B',
    ]);
  });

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
      '101 Y P1A P2A P3A 5 blocks Y → P3A 08:00:00 08:05:30 5m 30s ▾',
      '102 P3A P2B P1A Y 5 blocks P3A → Y 08:06:00 08:11:30 5m 30s ▾',
      '103 Y P1A P2A 3 blocks Y → P2A 08:20:00 08:23:30 3m 30s ▾',
      'V2 · 1 service',
      '201 Y P1B P2A P3B 5 blocks Y → P3B 08:03:00 08:08:30 5m 30s ▾',
    ]);
  });

  it('02 should open the stops of a service in its row from a row', async () => {
    await answer();
    const row = element.querySelectorAll<HTMLTableRowElement>('tr.service')[3];
    await click(row);
    await click(element.querySelectorAll<HTMLTableRowElement>('tr.service')[0]);
    const details = Array.from(element.querySelectorAll('tr.detail-row'));
    expect(details).toHaveLength(2);
    expect(text(details[0].querySelector('.detail-head'))).toBe(
      'Service 101 · V1 · 9 path nodes (5 blocks, 3 platforms) Computed from start time 08:00:00',
    );
    expect(rows('tr.detail-row tbody tr').slice(0, 3)).toEqual([
      '1 Y Yard — 08:00:00',
      '2 B1 Block · 30 s 08:00:00 08:00:30',
      '3 P1A Stop 60 s 08:00:30 08:01:30',
    ]);
    expect(rows('tr.detail-row tbody tr')[8]).toBe('9 P3A Stop 60 s 08:04:30 08:05:30');
    expect(text(details[1].querySelector('.detail-head b'))).toContain('Service 201');
    expect(element.querySelectorAll('tr.service.selected')).toHaveLength(1);
    expect(serviceRow(101).classList).toContain('selected');
  });

  it('should select one bar at a time and open its bar card', async () => {
    await answer();
    await click(button('15 min'));
    await click(bar(101));
    expect(selectedBars()).toEqual(['101']);
    expect(bar(101).getAttribute('aria-pressed')).toBe('true');
    expect(text(card()?.querySelector('.head') ?? null)).toBe('#101 Yard service out · Y → P3A ✕');
    await click(bar(201));
    expect(selectedBars()).toEqual(['201']);
    expect(element.querySelectorAll('app-bar-card')).toHaveLength(1);
    expect(text(card()?.querySelector('.head') ?? null)).toContain('#201');
    await click(bar(201));
    expect(card()).toBeNull();
    expect(selectedBars()).toEqual([]);
    expect(element.querySelectorAll('tr.detail-row')).toHaveLength(0);
  });

  it('should show the times, the stops by platform, the conflicts, and the actions in the card', async () => {
    await answer();
    conflicts.reads[0].resolve([occupancy]);
    await settle();
    await click(bar(101));
    expect(text(card()?.querySelector('.meta') ?? null)).toBe(
      'Vehicle V1 Start 08:00:00 End 08:05:30 Duration 5m 30s',
    );
    expect(text(card()?.querySelector('.section') ?? null)).toBe(
      'Path · 9 nodes · stop times at each platform',
    );
    expect(Array.from(card()?.querySelectorAll('.stops li') ?? []).map(text)).toEqual([
      'Y dep 08:00:00',
      'P1A 08:00:30 – 08:01:30 60 s via B1',
      'P2A 08:02:30 – 08:03:30 60 s via B3 B5',
      'P3A 08:04:30 – 08:05:30 60 s via B6 B7',
    ]);
    expect(text(card()?.querySelector('.no-conflicts') ?? null)).toBe('No conflicts');
    expect(Array.from(card()?.querySelectorAll('.actions button') ?? []).map(text)).toEqual([
      'Show in table',
      'Edit service',
      'Zoom to service',
    ]);
    await click(bar(103));
    expect(text(card()?.querySelector('.conflicts') ?? null)).toBe(
      `1 conflict Occupancy conflict : ${occupancy.message}`,
    );
  });

  it('should not zoom or scroll on a click on a readable bar', async () => {
    await answer();
    await click(button('15 min'));
    await showWidth(100);
    await scrollTo(20);
    await click(bar(101));
    expect(checkedZoom()).toBe('15 min');
    expect(scroller().scrollLeft).toBe(20);
  });

  it('should zoom to a readable step on a click and go back on Escape', async () => {
    await answer();
    await showWidth(100);
    expect(button('Following now')).toBeTruthy();
    await click(bar(101));
    expect(checkedZoom()).toBe('15 min');
    expect(scroller().scrollLeft).toBe(0);
    expect(text(element.querySelector('.status'))).toBe(
      'Zoomed to show #101. Press Escape to go back.',
    );
    await click(bar(201));
    expect(checkedZoom()).toBe('15 min');
    expect(scroller().scrollLeft).toBe(0);
    bar(201).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(card()).toBeNull();
    expect(checkedZoom()).toBe('30 min');
    expect(button('Following now').getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(bar(201));
  });

  it('should keep the zoom on close when the user zoomed after the click', async () => {
    await answer();
    await showWidth(100);
    await click(bar(101));
    await click(button('5 min'));
    await click(bar(101));
    expect(card()).toBeNull();
    expect(checkedZoom()).toBe('5 min');
  });

  it('should animate a zoom for 250 ms unless the system asks for reduced motion', async () => {
    await answer();
    await showWidth(100);
    const animate = vi.fn();
    Object.assign(Element.prototype, { animate });
    await click(bar(101));
    expect(animate).toHaveBeenCalled();
    expect(animate.mock.calls[0][1]).toEqual({ duration: 250, easing: 'ease-out' });
    await click(bar(101));
    animate.mockClear();
    matchMedia('(prefers-reduced-motion: reduce)');
    await click(bar(101));
    expect(animate).not.toHaveBeenCalled();
    Reflect.deleteProperty(Element.prototype, 'animate');
  });

  it('should close the card on a click outside the chart and the card', async () => {
    await answer();
    await click(bar(101));
    expect(card()).not.toBeNull();
    await click(card()?.querySelector('.meta') as HTMLElement);
    expect(card()).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await settle();
    expect(card()).toBeNull();
    expect(selectedBars()).toEqual([]);
  });

  it('should light the row of the selected bar without opening it', async () => {
    await answer();
    await click(bar(201));
    expect(serviceRow(201).classList).toContain('selected');
    expect(element.querySelectorAll('tr.detail-row')).toHaveLength(0);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('should open, scroll to, and focus the row on Show in table', async () => {
    await answer();
    await click(bar(201));
    await click(button('Show in table'));
    expect(card()).toBeNull();
    expect(selectedBars()).toEqual(['201']);
    expect(text(element.querySelector('tr.detail-row .detail-head b'))).toContain('Service 201');
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(scrollIntoView.mock.contexts[0]).toBe(serviceRow(201));
    expect(document.activeElement).toBe(serviceRow(201));
  });

  it('should select the bar of an opened row and scroll the chart to it with no card', async () => {
    await answer();
    await showWidth(100);
    await click(serviceRow(103));
    expect(selectedBars()).toEqual(['103']);
    expect(card()).toBeNull();
    expect(checkedZoom()).toBe('15 min');
    expect(scroller().scrollLeft).toBe(211);
    await click(serviceRow(103));
    expect(selectedBars()).toEqual([]);
    expect(checkedZoom()).toBe('15 min');
  });

  it('should light and scroll to the stops of the selected bar in the view by station', async () => {
    await answer();
    await click(button('By station'));
    await click(bar(201));
    const lit = Array.from(element.querySelectorAll<HTMLElement>('tr.selected'));
    expect(lit.map((row) => row.dataset['service'])).toEqual(['201', '201', '201']);
    await click(button('Show in table'));
    expect(scrollIntoView.mock.contexts[0]).toBe(lit[0]);
    expect(document.activeElement).toBe(lit[0]);
  });

  it('should open the edit drawer of the service in the Schedule Editor', async () => {
    await answer();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await click(bar(201));
    await click(button('Edit service'));
    expect(navigate).toHaveBeenCalledWith(['/schedule-editor'], {
      queryParams: { q: 201, edit: 201 },
    });
  });

  it('should give the chart one Tab stop and move along one vehicle with Left and Right', async () => {
    await answer();
    const stops = () =>
      Array.from(element.querySelectorAll<HTMLElement>('button.bar'))
        .filter((found) => found.tabIndex === 0)
        .map((found) => found.dataset['key']);
    expect(stops()).toEqual(['101']);
    expect(scroller().hasAttribute('tabindex')).toBe(false);
    await key(bar(101), 'ArrowRight');
    expect(document.activeElement).toBe(bar(102));
    expect(stops()).toEqual(['102']);
    await key(bar(102), 'ArrowLeft');
    expect(document.activeElement).toBe(bar(101));
    await click(bar(101));
    await key(bar(101), 'ArrowRight');
    expect(selectedBars()).toEqual(['102']);
    expect(text(card()?.querySelector('.head') ?? null)).toContain('#102');
    await key(bar(103), 'ArrowRight');
    expect(selectedBars()).toEqual(['102']);
  });

  it('should scroll to the start and the end of the range with Home and End', async () => {
    await answer();
    await click(button('5 min'));
    await showWidth(100);
    await key(bar(101), 'End');
    expect(scroller().scrollLeft).toBe(800);
    await key(bar(101), 'Home');
    expect(scroller().scrollLeft).toBe(0);
    expect(text(element.querySelector('.status'))).toBe(
      'Follow-now is off. Select Now to go back.',
    );
  });

  it('should show the card as a bottom sheet on a narrow screen', async () => {
    await answer();
    matchMedia('(max-width: 600px)');
    await click(bar(101));
    expect(card()).toBeNull();
    const sheet = () => document.querySelector('.bar-card-sheet app-bar-card');
    expect(text(sheet()?.querySelector('.head') ?? null)).toContain('#101');
    await click(bar(201));
    expect(text(sheet()?.querySelector('.head') ?? null)).toContain('#201');
    const handle = document.querySelector('.bar-card-sheet .sheet-handle') as HTMLElement;
    const capture = vi.spyOn(handle, 'setPointerCapture').mockImplementation(() => undefined);
    handle.dispatchEvent(
      new PointerEvent('pointerdown', { clientY: 100, pointerId: 7, bubbles: true }),
    );
    expect(capture).toHaveBeenCalledWith(7);
    handle.dispatchEvent(new PointerEvent('pointerup', { clientY: 200, bubbles: true }));
    await settle();
    await settle();
    expect(sheet()).toBeNull();
    expect(selectedBars()).toEqual([]);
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

  it('should show a yellow banner when the schedule has only a warning', async () => {
    await answer();
    conflicts.reads[0].resolve([yardReturn]);
    await settle();
    const banner = element.querySelector('.conflict-banner');
    expect(banner?.classList).toContain('warning');
    expect(banner?.getAttribute('role')).toBe('status');
    expect(
      Array.from(banner?.children ?? []).map((row) => row.textContent?.replace(/\s+/g, ' ').trim()),
    ).toEqual([
      '1 warning in the schedule',
      `⚠ Yard return warning: ${yardReturn.message}`,
      'A warning does not block a save. Check it in the Schedule Editor.',
    ]);
  });

  it('should mark the bar of a warning in yellow on the chart, the strip, and the card', async () => {
    await answer();
    conflicts.reads[0].resolve([yardReturn]);
    await settle();
    expect(bar(201).classList).toContain('warning');
    expect(bar(201).getAttribute('aria-label')).toBe(
      '#201 Y → P3B, V2, 08:03:00 to 08:08:30, has a warning',
    );
    expect(element.querySelectorAll('.track .conflict-mark.warning')).toHaveLength(1);
    expect(element.querySelectorAll('app-overview-strip .overview-bar.warning')).toHaveLength(1);
    expect(element.querySelectorAll('app-overview-strip .overview-bar.conflict')).toHaveLength(0);
    expect(element.querySelectorAll('app-overview-strip .conflict-mark.warning')).toHaveLength(1);
    await click(bar(201));
    const box = card()?.querySelector('.conflicts');
    expect(box?.classList).toContain('warning');
    expect(text(box?.querySelector('b') ?? null)).toBe('1 warning');
  });

  it('should keep a bar red when its service has an error and a warning', async () => {
    await answer();
    conflicts.reads[0].resolve([yardReturn, occupancy]);
    await settle();
    expect(bar(201).classList).toContain('conflict');
    expect(bar(201).classList).not.toContain('warning');
    expect(element.querySelectorAll('.track .conflict-mark.warning')).toHaveLength(0);
    await click(bar(201));
    const box = card()?.querySelector('.conflicts');
    expect(box?.classList).not.toContain('warning');
    expect(text(box?.querySelector('b') ?? null)).toBe('1 conflict and 1 warning');
  });

  it('should count conflicts and warnings apart in a red banner', async () => {
    await answer();
    conflicts.reads[0].resolve([occupancy, yardReturn]);
    await settle();
    const banner = element.querySelector('.conflict-banner');
    expect(banner?.classList).not.toContain('warning');
    expect(banner?.getAttribute('role')).toBe('alert');
    expect(
      Array.from(banner?.children ?? []).map((row) => row.textContent?.replace(/\s+/g, ' ').trim()),
    ).toEqual([
      '1 conflict and 1 warning in the schedule',
      `Occupancy conflict: ${occupancy.message}`,
      `⚠ Yard return warning: ${yardReturn.message}`,
      'Fix the conflict in the Schedule Editor. A warning does not block a save.',
    ]);
    expect(banner?.querySelectorAll('.warning-row')).toHaveLength(1);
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

import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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
import {
  barLabel,
  gapLabel,
  nowIntervalMs,
  pxPerMinute,
  scaleFloor,
  ScheduleViewerStore,
  zoomSteps,
} from './schedule-viewer-store';

describe('ScheduleViewerStore', () => {
  let store: ScheduleViewerStore;
  let gateway: FakeServicesGateway;
  let conflicts: FakeConflictsGateway;
  let version: WritableSignal<string | undefined>;

  async function wait(ms = 0) {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  }

  async function answer(list = services) {
    gateway.reads.at(-1)?.resolve(list);
    await wait();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 8, 12, 0));
    gateway = new FakeServicesGateway();
    conflicts = new FakeConflictsGateway();
    version = signal<string | undefined>(undefined);
    TestBed.configureTestingModule({
      providers: [
        ScheduleViewerStore,
        { provide: ServicesGateway, useValue: gateway },
        { provide: ConflictsGateway, useValue: conflicts },
        { provide: ScheduleEventsGateway, useValue: { version } },
      ],
    });
    store = TestBed.inject(ScheduleViewerStore);
    await wait();
  });

  afterEach(() => vi.useRealTimers());

  it('should round the range to 30 min and draw it at the scale of the zoom step', async () => {
    await answer();
    expect(store.range()).toEqual({ startS: eight, endS: eight + 1800 });
    expect(store.scale()).toEqual({ pxPerS: 0.1, width: 180, tickWidth: 180, ticks: [] });
    store.setZoom(5);
    expect(store.scale()?.width).toBe(900);
    expect(store.scale()?.tickWidth).toBe(150);
    expect(store.scale()?.ticks.map((tick) => [tick.label, tick.left, tick.hour])).toEqual([
      ['08:05', 150, false],
      ['08:10', 300, false],
      ['08:15', 450, false],
      ['08:20', 600, false],
      ['08:25', 750, false],
    ]);
    expect(store.scheduleSpan()).toBe('08:00:00 – 08:23:30');
    expect(store.vehicleCount()).toBe(2);
  });

  it('should keep every zoom step at or above the scale floor', () => {
    const loop = { ...timed(1408, 'V1', eight, ['P1A', 'B3', 'P1A']), end_s: eight + 478 };
    expect(zoomSteps.map((zoom) => pxPerMinute[zoom])).toEqual([6, 12, 30]);
    expect(zoomSteps.every((zoom) => pxPerMinute[zoom] >= scaleFloor)).toBe(true);
    expect(zoomSteps.map((zoom) => barLabel(loop, (478 / 60) * pxPerMinute[zoom]))).toEqual([
      '#1408',
      '#1408',
      '#1408 P1A → P1A',
    ]);
  });

  it('should show a label only when it fits and hide it otherwise', () => {
    const service = services[1];
    expect(barLabel(service, 95)).toBe('#101 Y → P3A');
    expect(barLabel(service, 94)).toBe('#101');
    expect(barLabel(service, 39)).toBe('');
    expect(gapLabel(1562, 156)).toBe('Yard 26m 02s');
    expect(gapLabel(362, 36)).toBe('6m');
    expect(gapLabel(362, 22)).toBe('');
    expect(gapLabel(30, 82)).toBe('Yard 0m 30s');
    expect(gapLabel(30, 81)).toBe('');
  });

  it('should measure a label in its font and count the padding and the border', () => {
    const context = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    const measure = context.measureText.bind(context);
    vi.spyOn(context, 'measureText').mockImplementation((text) =>
      text === '#4321 Y → P3A' ? ({ width: 95 } as TextMetrics) : measure(text),
    );
    const service = timed(4321, 'V4', eight, [
      'Y',
      'B1',
      'P1A',
      'B3',
      'B5',
      'P2A',
      'B6',
      'B7',
      'P3A',
    ]);
    expect(barLabel(service, 107)).toBe('#4321 Y → P3A');
    expect(barLabel(service, 106)).toBe('#4321');
  });

  it('should give one lane to each vehicle with one bar for each service', async () => {
    await answer();
    store.setZoom(5);
    expect(
      store
        .lanes()
        .map((lane) => [
          lane.vehicleId,
          lane.bars.map((bar) => [bar.service.service_id, bar.label, bar.left, bar.width]),
        ]),
    ).toEqual([
      [
        'V1',
        [
          [101, '#101 Y → P3A', 0, 165],
          [102, '#102 P3A → Y', 180, 165],
          [103, '#103 Y → P2A', 600, 105],
        ],
      ],
      ['V2', [[201, '#201 Y → P3B', 90, 165]]],
    ]);
    store.setZoom(30);
    expect(store.lanes()[0].bars.map((bar) => bar.label)).toEqual(['', '', '']);
  });

  it('should mark the wait in the yard between two services of one vehicle', async () => {
    await answer();
    expect(store.lanes()[0].gaps).toEqual([
      { key: '102-103', waitS: 510, label: '8m', left: 69, width: 51 },
    ]);
    store.setZoom(15);
    expect(store.lanes()[0].gaps[0].label).toBe('Yard 8m 30s');
    expect(store.lanes()[1].gaps).toEqual([]);
  });

  it('should move the current time line every 30 seconds', async () => {
    await answer();
    expect(store.nowLeft()).toBe(72);
    expect(store.nowNote()).toBeNull();
    await wait(nowIntervalMs);
    expect(store.nowLeft()).toBe(75);
  });

  it('should show no line and disable the Now button outside the range', async () => {
    vi.setSystemTime(new Date(2026, 11, 18, 7, 12, 0));
    await wait(nowIntervalMs);
    await answer();
    store.viewWidth.set(100);
    expect(store.nowLeft()).toBeNull();
    expect(store.isFollowing()).toBe(false);
    expect(store.scrollLeft()).toBe(0);
    expect(store.nowNote()).toBe('Now 07:12 is before the first service.');
    vi.setSystemTime(new Date(2026, 11, 18, 9, 0, 0));
    await wait(nowIntervalMs);
    expect(store.nowNote()).toBe('Now 09:00 is after the last service.');
  });

  it('should keep the current time line at 25% of the visible width while it follows now', async () => {
    await answer();
    store.setZoom(5);
    store.viewWidth.set(100);
    expect(store.isFollowing()).toBe(true);
    expect(store.scrollLeft()).toBe(335);
    await wait(nowIntervalMs);
    expect(store.scrollLeft()).toBe(350);
    store.scrolled(350);
    store.scrolled(351);
    expect(store.isFollowing()).toBe(true);
  });

  it('should stop following on a manual scroll and follow again on Now', async () => {
    await answer();
    store.setZoom(5);
    store.viewWidth.set(100);
    store.scrolled(500);
    expect(store.isFollowing()).toBe(false);
    expect(store.viewStartS()).toBe(eight + 1000);
    expect(store.scrollLeft()).toBe(500);
    expect(store.nowSide()).toBe('before');
    await wait(nowIntervalMs);
    expect(store.scrollLeft()).toBe(500);
    store.scrolled(0);
    expect(store.nowSide()).toBe('after');
    store.followNow();
    expect(store.isFollowing()).toBe(true);
    expect(store.scrollLeft()).toBe(350);
    expect(store.nowSide()).toBe('inside');
  });

  it('should keep the center time when the zoom step changes', async () => {
    await answer();
    store.setZoom(5);
    store.viewWidth.set(100);
    store.scrolled(500);
    store.setZoom(15);
    expect(store.viewStartS()).toBe(eight + 850);
    expect(store.scrollLeft()).toBe(170);
  });

  it('should keep the scroll position in time after a schedule event', async () => {
    await answer();
    store.setZoom(5);
    store.viewWidth.set(100);
    store.scrolled(500);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    await answer([...services, timed(301, 'V3', eight - 1200, ['Y', 'B1', 'P1A'])]);
    expect(store.range()).toEqual({ startS: eight - 1800, endS: eight + 1800 });
    expect(store.viewStartS()).toBe(eight + 1000);
    expect(store.scrollLeft()).toBe(1400);
    store.followNow();
    gateway.version = 'a-2';
    version.set('a-2');
    await wait();
    await answer();
    expect(store.scrollLeft()).toBe(335);
  });

  it('should move the visible window of the overview strip and stop following', async () => {
    await answer();
    store.setZoom(5);
    store.viewWidth.set(100);
    expect(store.overviewWindow().left).toBeCloseTo(37.22, 2);
    expect(store.overviewWindow().width).toBeCloseTo(11.11, 2);
    store.showWindowAt(0.5);
    expect(store.isFollowing()).toBe(false);
    expect(store.scrollLeft()).toBe(450);
    expect(store.overviewWindow().left).toBe(50);
    store.showWindowAt(2);
    expect(store.scrollLeft()).toBe(800);
  });

  it('should list the stops of each station by arrival time', async () => {
    await answer();
    expect(
      store
        .stationGroups()
        .map((group) => [
          group.stationId,
          group.stops.map((stop) => `${stop.platformId} ${stop.service.service_id}`),
        ]),
    ).toEqual([
      ['S1', ['P1A 101', 'P1B 201', 'P1A 102', 'P1A 103']],
      ['S2', ['P2A 101', 'P2A 201', 'P2B 102', 'P2A 103']],
      ['S3', ['P3A 101', 'P3A 102', 'P3B 201']],
    ]);
  });

  it('should open several services at the same time', async () => {
    await answer();
    store.toggle(101);
    store.toggle(201);
    store.toggle(101);
    store.toggle(103);
    expect([...store.openServiceIds()]).toEqual([201, 103]);
  });

  it('should read again on a new version and keep the old data during the read', async () => {
    await answer();
    expect([gateway.reads.length, store.serviceList().length]).toEqual([1, 4]);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    expect(gateway.reads).toHaveLength(2);
    expect(store.serviceList()).toHaveLength(4);
    await answer([timed(301, 'V3', eight, ['Y', 'B1', 'P1A'])]);
    expect(store.serviceList().map((service) => service.service_id)).toEqual([301]);
  });

  it('should not read for the first event when it has the version on the screen', async () => {
    await answer();
    version.set('a-0');
    await wait();
    expect(gateway.reads).toHaveLength(1);
    version.set('a-1');
    await wait();
    expect(gateway.reads).toHaveLength(2);
  });

  it('should wait for a read before it compares a new version', async () => {
    version.set('a-0');
    await wait();
    await answer();
    expect(gateway.reads).toHaveLength(1);
  });

  it('should keep the old data when a read fails', async () => {
    await answer();
    expect(store.serviceList()).toHaveLength(4);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    gateway.reads[1].reject(new Error('down'));
    await wait();
    expect(store.services.error()?.message).toBe('down');
    expect(store.serviceList()).toHaveLength(4);
    store.reload();
    await wait();
    expect(gateway.reads).toHaveLength(3);
    await answer();
    expect(store.services.error()).toBeUndefined();
  });

  it('should read the conflicts after each read of the services', async () => {
    expect(conflicts.reads).toHaveLength(0);
    await answer();
    expect(conflicts.reads).toHaveLength(1);
    conflicts.reads[0].resolve([occupancy, lowBattery]);
    await wait();
    expect(store.conflictList()).toEqual([occupancy, lowBattery]);
    expect([...store.conflictServiceIds()]).toEqual([103, 201]);
    expect(store.overviewConflicts().map((left) => left.toFixed(2))).toEqual(['68.33', '70.00']);
    expect(
      store
        .overviewBars()
        .filter((bar) => bar.conflict)
        .map((bar) => [bar.key, bar.row]),
    ).toEqual([
      [103, 0],
      [201, 1],
    ]);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    expect(conflicts.reads).toHaveLength(1);
    await answer([...services]);
    expect(conflicts.reads).toHaveLength(2);
    expect(store.conflictList()).toEqual([occupancy, lowBattery]);
    conflicts.reads[1].resolve([]);
    await wait();
    expect(store.conflictList()).toEqual([]);
    expect(store.conflictServiceIds().size).toBe(0);
  });

  it('should mark the bars only when the conflicts have the version of the services', async () => {
    await answer();
    conflicts.reads[0].resolve([occupancy]);
    await wait();
    expect([...store.conflictServiceIds()]).toEqual([103, 201]);
    gateway.version = 'a-1';
    conflicts.version = 'a-2';
    version.set('a-1');
    await wait();
    await answer([...services]);
    expect(store.conflictList()).toEqual([occupancy]);
    expect(store.conflictServiceIds().size).toBe(0);
    conflicts.reads[1].resolve([lowBattery]);
    await wait();
    expect(store.conflictList()).toEqual([lowBattery]);
    expect(store.conflictServiceIds().size).toBe(0);
    gateway.version = 'a-2';
    version.set('a-2');
    await wait();
    await answer([...services]);
    conflicts.reads[2].resolve([lowBattery]);
    await wait();
    expect([...store.conflictServiceIds()]).toEqual([103]);
  });

  it('should not read the conflicts again for an event with the version on the screen', async () => {
    await answer();
    version.set('a-0');
    await wait();
    expect(conflicts.reads).toHaveLength(1);
  });
});

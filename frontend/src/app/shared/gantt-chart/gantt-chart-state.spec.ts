import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { eight, timed } from './gantt-chart-fixtures';
import {
  barLabel,
  type ChartConflict,
  type ChartService,
  gapLabel,
  cardStops,
  GanttChartState,
  hitArea,
  isReadable,
  nowIntervalMs,
  pxPerMinute,
  scaleFloor,
  serviceKind,
  zoomSteps,
} from './gantt-chart-state';

const services = [
  timed(102, 'V1', eight + 360, ['P3A', 'B10', 'B11', 'P2B', 'B12', 'B13', 'P1A', 'B1', 'Y']),
  timed(101, 'V1', eight, ['Y', 'B1', 'P1A', 'B3', 'B5', 'P2A', 'B6', 'B7', 'P3A']),
  timed(201, 'V2', eight + 180, ['Y', 'B2', 'P1B', 'B4', 'B5', 'P2A', 'B6', 'B8', 'P3B']),
  timed(103, 'V1', eight + 1200, ['Y', 'B1', 'P1A', 'B3', 'B5', 'P2A']),
];

const shortServices = [
  { ...timed(594, 'V1', eight, ['P1A', 'B3', 'P1A']), end_s: eight + 478 },
  { ...timed(595, 'V1', eight + 478, ['P1A', 'B1', 'Y']), end_s: eight + 508 },
  { ...timed(599, 'V1', eight + 868, ['Y', 'B1', 'P1A']), end_s: eight + 898 },
  { ...timed(600, 'V1', eight + 898, ['P1A', 'B3', 'P1A']), end_s: eight + 1376 },
];

const occupancy: ChartConflict = {
  kind: 'occupancy',
  message: 'V1 and V2 are in B5 at the same time.',
  level: 'error',
  service_ids: [103, 201],
  vehicle_ids: ['V1', 'V2'],
  start_s: eight + 1230,
  end_s: eight + 1260,
};

const lowBattery: ChartConflict = {
  kind: 'low_battery',
  message: 'V1 is low.',
  level: 'error',
  service_ids: [103],
  vehicle_ids: ['V1'],
  start_s: eight + 1260,
  end_s: eight + 1260,
};

function zoomLabels(service: ChartService): string[] {
  return zoomSteps.map((zoom) =>
    barLabel(service, ((service.end_s - service.start_s) / 60) * pxPerMinute[zoom]),
  );
}

describe('GanttChartState', () => {
  const list = signal<readonly ChartService[]>([]);
  const conflicts = signal<readonly ChartConflict[]>([]);
  const followAtStart = signal(true);
  let chart: GanttChartState<ChartService>;

  async function wait(ms = 0) {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  }

  function answer(next: readonly ChartService[] = services) {
    list.set(next);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 8, 12, 0));
    list.set([]);
    conflicts.set([]);
    followAtStart.set(true);
    chart = TestBed.runInInjectionContext(
      () => new GanttChartState(list, conflicts, followAtStart),
    );
  });

  afterEach(() => vi.useRealTimers());

  it('should round the range to 30 min and draw it at the scale of the zoom step', async () => {
    answer();
    expect(chart.range()).toEqual({ startS: eight, endS: eight + 1800 });
    expect(chart.scale()).toEqual({ pxPerS: 0.1, width: 180, tickWidth: 180, ticks: [] });
    chart.setZoom(5);
    expect(chart.scale()?.width).toBe(900);
    expect(chart.scale()?.tickWidth).toBe(150);
    expect(chart.scale()?.ticks.map((tick) => [tick.label, tick.left, tick.hour])).toEqual([
      ['08:05', 150, false],
      ['08:10', 300, false],
      ['08:15', 450, false],
      ['08:20', 600, false],
      ['08:25', 750, false],
    ]);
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

  it('should grow the hit area of a short bar to 24 px only into free space', () => {
    expect(hitArea(100, 3, 50, 50)).toEqual({ hitLeft: 100, hitWidth: 24 });
    expect(hitArea(100, 3, 0, 5)).toEqual({ hitLeft: 100, hitWidth: 8 });
    expect(hitArea(100, 3, 30, 10)).toEqual({ hitLeft: 79, hitWidth: 24 });
    expect(hitArea(100, 3, 8, 6)).toEqual({ hitLeft: 92, hitWidth: 17 });
    expect(hitArea(100, 48, 0, 0)).toEqual({ hitLeft: 100, hitWidth: 48 });
    answer(shortServices);
    const [loop, yardIn, yardOut] = chart.lanes()[0].bars;
    expect(yardIn.hitLeft).toBeCloseTo(loop.left + loop.width + 1);
    expect(yardIn.hitWidth).toBeCloseTo(20);
    expect(yardIn.hitLeft + yardIn.hitWidth).toBeLessThanOrEqual(yardOut.hitLeft);
    chart.setZoom(15);
    const [, wideIn, wideOut] = chart.lanes()[0].bars;
    expect([wideIn.hitLeft, wideIn.hitWidth]).toEqual([wideIn.left, 24]);
    expect([wideOut.hitLeft + wideOut.hitWidth, wideOut.hitWidth]).toEqual([
      wideOut.left + wideOut.width,
      24,
    ]);
  });

  it('should put the ID of a short bar in the yard gap beside it when the pill fits', () => {
    answer(shortServices);
    const outside = () => chart.lanes()[0].bars.map((bar) => bar.outside?.text ?? null);
    expect(outside()).toEqual([null, null, null, null]);
    expect(chart.lanes()[0].gaps[0].label).toBe('6m');
    chart.setZoom(15);
    expect(outside()).toEqual([null, '#595', null, null]);
    expect(chart.lanes()[0].gaps[0].label).toBe('6m');
    chart.setZoom(5);
    expect(outside()).toEqual([null, '#595', '#599', null]);
    const [, yardIn, yardOut] = chart.lanes()[0].bars;
    expect(yardIn.outside?.left).toBe(yardIn.left + yardIn.width + 3);
    expect((yardOut.outside?.left ?? 0) + (yardOut.outside?.width ?? 0)).toBe(yardOut.left - 3);
    expect(chart.lanes()[0].gaps[0].label).toBe('Yard 6m 00s');
  });

  it('should call a 30 s bar readable only at 5 min and a loop readable at 30 min', () => {
    answer(shortServices);
    const readable = () => chart.lanes()[0].bars.map((bar) => bar.readable);
    expect(readable()).toEqual([true, false, false, true]);
    chart.setZoom(15);
    expect(readable()).toEqual([true, false, false, true]);
    chart.setZoom(5);
    expect(readable()).toEqual([true, true, true, true]);
    expect(isReadable({ width: 11, label: '#1', outside: null })).toBe(false);
    expect(isReadable({ width: 12, label: '', outside: null })).toBe(false);
  });

  it('should pick the first finer readable zoom step for a bar that is not readable', () => {
    answer(shortServices);
    expect(chart.readableZoom('594')).toBeNull();
    expect(chart.readableZoom('595')).toBe(5);
    chart.setZoom(15);
    expect(chart.readableZoom('599')).toBe(5);
    chart.setZoom(5);
    expect(chart.readableZoom('599')).toBeNull();
  });

  it('should restore the view of the first zooming click only while the user did not move it', () => {
    answer(shortServices);
    chart.viewWidth.set(200);
    chart.select('595');
    expect([chart.zoom(), chart.isFollowing()]).toEqual([5, false]);
    expect(chart.scrollLeft()).toBe(147);
    chart.select('599');
    expect(chart.selectedKey()).toBe('599');
    chart.close();
    expect([chart.zoom(), chart.isFollowing(), chart.selectedKey()]).toEqual([30, true, null]);
    chart.select('595');
    chart.scrolled(0);
    chart.close();
    expect(chart.zoom()).toBe(5);
    chart.setZoom(30);
    chart.select('595');
    chart.setZoom(15);
    chart.close();
    expect(chart.zoom()).toBe(15);
  });

  it('should select a bar from outside with no card and center it without a way back', () => {
    answer(shortServices);
    chart.viewWidth.set(200);
    chart.reveal('599');
    expect([chart.selectedKey(), chart.cardOpen(), chart.zoom()]).toEqual(['599', false, 5]);
    expect(chart.scrollLeft()).toBe(342);
    chart.reveal(null);
    expect([chart.selectedKey(), chart.zoom()]).toEqual([null, 5]);
  });

  it('should zoom to the finest step that shows the whole service', () => {
    answer(shortServices);
    chart.viewWidth.set(200);
    chart.zoomToService('594');
    expect(chart.zoom()).toBe(15);
    chart.viewWidth.set(1300);
    chart.zoomToService('594');
    expect(chart.zoom()).toBe(5);
  });

  it('should list each stop with its times and the blocks before it', () => {
    const [loop, yardIn] = [services[1], services[0]];
    expect(
      cardStops(loop.path).map((stop) => [stop.nodeId, stop.times, stop.stopTime, stop.via]),
    ).toEqual([
      ['Y', 'dep 08:00:00', '', []],
      ['P1A', '08:00:30 – 08:01:30', '60 s', ['B1']],
      ['P2A', '08:02:30 – 08:03:30', '60 s', ['B3', 'B5']],
      ['P3A', '08:04:30 – 08:05:30', '60 s', ['B6', 'B7']],
    ]);
    expect(cardStops(yardIn.path).at(-1)).toMatchObject({
      nodeId: 'Y',
      times: 'arr 08:11:30',
      stopTime: '',
    });
    expect([loop, yardIn, services[3], shortServices[0]].map(serviceKind)).toEqual([
      'Yard service out',
      'Yard service in',
      'Yard service out',
      'Loop',
    ]);
  });

  it('should give one lane to each vehicle with one bar for each service', async () => {
    answer();
    chart.setZoom(5);
    expect(
      chart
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
    chart.setZoom(30);
    expect(chart.lanes()[0].bars.map((bar) => bar.label)).toEqual(['', '', '']);
  });

  it('should mark the wait in the yard between two services of one vehicle', async () => {
    answer();
    expect(chart.lanes()[0].gaps).toEqual([
      {
        key: '102-103',
        waitS: 510,
        label: '',
        left: 69,
        width: 51,
        insetLeft: expect.closeTo(39.4),
        insetRight: 0,
      },
    ]);
    chart.setZoom(15);
    expect(chart.lanes()[0].gaps[0].label).toBe('Yard 8m 30s');
    expect(chart.lanes()[1].gaps).toEqual([]);
  });

  it('should move the current time line every 30 seconds', async () => {
    answer();
    expect(chart.nowLeft()).toBe(72);
    expect(chart.nowNote()).toBeNull();
    const lanes = chart.lanes();
    await wait(nowIntervalMs);
    expect(chart.nowLeft()).toBe(75);
    expect(chart.lanes()).toBe(lanes);
  });

  it('should show no line and disable the Now button outside the range', async () => {
    vi.setSystemTime(new Date(2026, 11, 18, 7, 12, 0));
    await wait(nowIntervalMs);
    answer();
    chart.viewWidth.set(100);
    expect(chart.nowLeft()).toBeNull();
    expect(chart.isFollowing()).toBe(false);
    expect(chart.scrollLeft()).toBe(0);
    expect(chart.nowNote()).toBe('Now 07:12 is before the first service.');
    vi.setSystemTime(new Date(2026, 11, 18, 9, 0, 0));
    await wait(nowIntervalMs);
    expect(chart.nowNote()).toBe('Now 09:00 is after the last service.');
  });

  it('should keep the current time line at 25% of the visible width while it follows now', async () => {
    answer();
    chart.setZoom(5);
    chart.viewWidth.set(100);
    expect(chart.isFollowing()).toBe(true);
    expect(chart.scrollLeft()).toBe(335);
    await wait(nowIntervalMs);
    expect(chart.scrollLeft()).toBe(350);
    chart.scrolled(350);
    chart.scrolled(351);
    expect(chart.isFollowing()).toBe(true);
  });

  it('should stop following on a manual scroll and follow again on Now', async () => {
    answer();
    chart.setZoom(5);
    chart.viewWidth.set(100);
    chart.scrolled(500);
    expect(chart.isFollowing()).toBe(false);
    expect(chart.viewStartS()).toBe(eight + 1000);
    expect(chart.scrollLeft()).toBe(500);
    expect(chart.nowSide()).toBe('before');
    await wait(nowIntervalMs);
    expect(chart.scrollLeft()).toBe(500);
    chart.scrolled(0);
    expect(chart.nowSide()).toBe('after');
    chart.followNow();
    expect(chart.isFollowing()).toBe(true);
    expect(chart.scrollLeft()).toBe(350);
    expect(chart.nowSide()).toBe('inside');
  });

  it('should keep the center time when the zoom step changes', async () => {
    answer();
    chart.setZoom(5);
    chart.viewWidth.set(100);
    chart.scrolled(500);
    chart.setZoom(15);
    expect(chart.viewStartS()).toBe(eight + 850);
    expect(chart.scrollLeft()).toBe(170);
  });

  it('should keep the scroll position in time when the services change', async () => {
    answer();
    chart.setZoom(5);
    chart.viewWidth.set(100);
    chart.scrolled(500);
    answer([...services, timed(301, 'V3', eight - 1200, ['Y', 'B1', 'P1A'])]);
    expect(chart.range()).toEqual({ startS: eight - 1800, endS: eight + 1800 });
    expect(chart.viewStartS()).toBe(eight + 1000);
    expect(chart.scrollLeft()).toBe(1400);
    chart.followNow();
    answer([...services]);
    expect(chart.scrollLeft()).toBe(335);
  });

  it('should move the visible window of the overview strip and stop following', async () => {
    answer();
    chart.setZoom(5);
    chart.viewWidth.set(100);
    expect(chart.overviewWindow().left).toBeCloseTo(37.22, 2);
    expect(chart.overviewWindow().width).toBeCloseTo(11.11, 2);
    chart.showWindowAt(0.5);
    expect(chart.isFollowing()).toBe(false);
    expect(chart.scrollLeft()).toBe(450);
    expect(chart.overviewWindow().left).toBe(50);
    chart.showWindowAt(2);
    expect(chart.scrollLeft()).toBe(800);
  });

  it('should mark the bars and the overview strip with each conflict', () => {
    answer();
    conflicts.set([occupancy, lowBattery]);
    expect([...chart.conflictLevels().keys()]).toEqual(['201', '103']);
    expect(chart.overviewConflicts().map(({ left }) => left.toFixed(2))).toEqual([
      '68.33',
      '70.00',
    ]);
    expect(
      chart
        .overviewBars()
        .filter((bar) => bar.level !== null)
        .map((bar) => [bar.key, bar.row]),
    ).toEqual([
      ['103', 0],
      ['201', 1],
    ]);
    conflicts.set([]);
    expect(chart.conflictLevels().size).toBe(0);
  });

  it('should mark a warning in yellow and let an error of the same bar or time win', () => {
    answer();
    const yardReturn: ChartConflict = {
      ...lowBattery,
      kind: 'yard_return',
      level: 'warning',
      service_ids: [103, 201],
    };
    conflicts.set([yardReturn, occupancy]);
    expect([...chart.conflictLevels()]).toEqual([
      ['201', 'error'],
      ['103', 'error'],
    ]);
    conflicts.set([yardReturn, { ...occupancy, service_ids: [201] }]);
    expect([...chart.conflictLevels()]).toEqual([
      ['201', 'error'],
      ['103', 'warning'],
    ]);
    expect(chart.overviewBars().map((bar) => [bar.key, bar.level])).toContainEqual([
      '103',
      'warning',
    ]);
    expect(chart.overviewConflicts().map(({ level }) => level)).toEqual(['warning', 'error']);
    conflicts.set([yardReturn, { ...occupancy, start_s: lowBattery.start_s }]);
    expect(chart.overviewConflicts().map(({ level }) => level)).toEqual(['error']);
  });

  it('should label a service that is not saved by its ends and mark it by vehicle and time', () => {
    const loop = {
      ...timed(0, 'V2', eight, ['P1A', 'B3', 'P1A']),
      end_s: eight + 478,
      service_id: null,
    };
    const yardService = { ...timed(0, 'V2', eight - 120, ['Y', 'B1', 'P1A']), service_id: null };
    answer([loop, yardService]);
    chart.setZoom(15);
    expect(chart.lanes()[0].bars.map((bar) => [bar.key, bar.label])).toEqual([
      ['V2@28680', ''],
      ['V2@28800', 'P1A → P1A'],
    ]);
    conflicts.set([
      {
        kind: 'overlap',
        message: 'Overlap.',
        level: 'error',
        service_ids: [null],
        vehicle_ids: ['V2'],
        start_s: eight + 60,
        end_s: eight + 90,
      },
    ]);
    expect([...chart.conflictLevels()]).toEqual([['V2@28800', 'error']]);
  });

  it('should give a service that is not saved the most useful label that fits at each zoom step', () => {
    const unsaved = (startS: number, endS: number, nodeIds: string[]) => ({
      ...timed(0, 'V2', startS, nodeIds),
      end_s: endS,
      service_id: null,
    });
    const loop = unsaved(eight, eight + 478, ['P1A', 'B3', 'P1A']);
    const fromYard = unsaved(eight - 30, eight, ['Y', 'B1', 'P1A']);
    const slowFromYard = unsaved(eight - 120, eight, ['Y', 'B1', 'P1A']);
    const slowToYard = unsaved(eight, eight + 540, ['P1A', 'B1', 'Y']);
    expect(zoomLabels(loop)).toEqual(['Loop', 'P1A → P1A', 'P1A → P1A 08:00']);
    expect(zoomLabels(fromYard)).toEqual(['', '', '']);
    expect(zoomLabels(slowFromYard)).toEqual(['', '', 'Yard →']);
    expect(zoomLabels(slowToYard)).toEqual(['→ Yard', 'P1A → Y 08:00', 'P1A → Y 08:00']);
    expect(barLabel(slowToYard, 61)).toBe('P1A → Y');
    expect(barLabel(loop, 39)).toBe('');
    expect(barLabel(slowToYard, 53)).toBe('');
  });

  it('should keep the labels of saved services at each zoom step', () => {
    const loop = { ...timed(1408, 'V1', eight, ['P1A', 'B3', 'P1A']), end_s: eight + 478 };
    const yardService = { ...timed(1409, 'V1', eight, ['P1A', 'B1', 'Y']), end_s: eight + 600 };
    expect(zoomLabels(loop)).toEqual(['#1408', '#1408', '#1408 P1A → P1A']);
    expect(zoomLabels(yardService)).toEqual(['#1409', '#1409 P1A → Y', '#1409 P1A → Y']);
  });

  it('should start at the start of the range when it does not follow now at the start', () => {
    followAtStart.set(false);
    answer();
    chart.setZoom(5);
    chart.viewWidth.set(100);
    expect(chart.nowLeft()).toBe(360);
    expect(chart.isFollowing()).toBe(false);
    expect(chart.scrollLeft()).toBe(0);
    chart.followNow();
    expect(chart.scrollLeft()).toBe(335);
  });
});

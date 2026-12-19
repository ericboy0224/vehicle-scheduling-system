import { eight, timed } from './gantt-chart-fixtures';
import {
  buildLanes,
  type ChartService,
  type Lane,
  minBarSpacePx,
  outsideMarginPx,
  pxPerMinute,
  spacedPlaces,
  type ZoomStep,
  zoomSteps,
} from './gantt-chart-state';

const half = 1800;

function service(id: number | null, startS: number, endS: number, nodeIds: string[]) {
  return { ...timed(id ?? 0, 'V1', startS, nodeIds), service_id: id, end_s: endS };
}

const loop = (id: number | null, startS: number) =>
  service(id, startS, startS + 478, ['P1A', 'B3', 'P1A']);
const yardIn = (id: number | null, startS: number, lengthS = 30) =>
  service(id, startS, startS + lengthS, ['P1A', 'B1', 'Y']);
const yardOut = (id: number | null, startS: number, lengthS = 30) =>
  service(id, startS, startS + lengthS, ['Y', 'B1', 'P1A']);

function shift(gapS: number, ids: (number | null)[] = [408, 409, 410, 411]) {
  const inS = eight + 478;
  const outS = inS + 30 + gapS;
  return [loop(ids[0], eight), yardIn(ids[1], inS), yardOut(ids[2], outS), loop(ids[3], outS + 30)];
}

function lane(list: ChartService[], zoom: ZoomStep, startS = eight, endS = eight + 2 * half) {
  return buildLanes(list, { startS, endS }, zoom)[0];
}

type Box = [string, number, number];

function overlaps(lane: Lane<ChartService>, trackWidth: number): string[] {
  const boxes: Box[] = [
    ...lane.bars.map((bar): Box => [`bar ${bar.key}`, bar.left, bar.left + bar.width]),
    ...lane.bars.flatMap((bar): Box[] =>
      bar.outside
        ? [[`pill ${bar.key}`, bar.outside.left, bar.outside.left + bar.outside.width]]
        : [],
    ),
    ...lane.gaps
      .filter((gap) => gap.label !== '')
      .map((gap): Box => [
        `gap label ${gap.key}`,
        gap.left + gap.insetLeft,
        gap.left + gap.width - gap.insetRight,
      ]),
  ];
  const problems = boxes
    .filter(([, left, right]) => left < 0 || right > trackWidth)
    .map(([name]) => `${name} leaves the track`);
  boxes.forEach(([name, left, right], index) =>
    boxes.slice(index + 1).forEach(([other, otherLeft, otherRight]) => {
      if (left < otherRight && otherLeft < right) {
        problems.push(`${name} overlaps ${other}`);
      }
    }),
  );
  return problems;
}

function pills(lane: Lane<ChartService>) {
  return lane.bars.map((bar) => bar.outside?.text ?? null);
}

function side(lane: Lane<ChartService>) {
  return lane.bars.map((bar) =>
    bar.outside === null ? null : bar.outside.left < bar.left ? 'left' : 'right',
  );
}

describe('short bar layout', () => {
  it('should keep 2 px between touching bars and keep a short bar at least 3 px wide', () => {
    const rounded = (places: { left: number; width: number }[]) =>
      places.map((place) => ({
        left: Math.round(place.left * 1000) / 1000,
        width: Math.round(place.width * 1000) / 1000,
      }));
    expect(
      rounded(
        spacedPlaces(
          [
            { left: 0, width: 47.8 },
            { left: 47.8, width: 3 },
            { left: 86.8, width: 3 },
            { left: 89.8, width: 47.8 },
          ],
          180,
        ),
      ),
    ).toEqual([
      { left: 0, width: 47.8 },
      { left: 49.8, width: 3 },
      { left: 84.8, width: 3 },
      { left: 89.8, width: 47.8 },
    ]);
    expect(
      spacedPlaces(
        [
          { left: 0, width: 15 },
          { left: 15, width: 150 },
        ],
        300,
      ),
    ).toEqual([
      { left: 0, width: 13 },
      { left: 15, width: 150 },
    ]);
    for (const zoom of zoomSteps) {
      const bars = lane(shift(360), zoom).bars;
      bars.slice(1).forEach((bar, index) => {
        const previous = bars[index];
        expect(bar.left - previous.left - previous.width).toBeGreaterThanOrEqual(
          minBarSpacePx - 1e-9,
        );
        expect(bar.width).toBeGreaterThanOrEqual(3);
      });
    }
  });

  it('should give a yard service the yard style and a loop the loop style', () => {
    expect(lane(shift(360), 30).bars.map((bar) => bar.yard)).toEqual([false, true, true, false]);
  });

  it('should keep the 24 px hit area of a short bar off its neighbors', () => {
    const narrow = lane(shift(360), 30).bars;
    expect(narrow[1].hitWidth).toBeCloseTo(3 + 1 + 16);
    for (const zoom of zoomSteps) {
      const bars = lane(shift(360), zoom).bars;
      if (zoom !== 30) {
        expect(bars[1].hitWidth).toBeGreaterThanOrEqual(24);
        expect(bars[2].hitWidth).toBeGreaterThanOrEqual(24);
      }
      bars.slice(1).forEach((bar, index) => {
        expect(bars[index].hitLeft + bars[index].hitWidth).toBeLessThanOrEqual(bar.hitLeft + 1e-9);
      });
    }
  });

  it('should label the short services of a 6 min yard gap before the gap', () => {
    const at = (zoom: ZoomStep) => lane(shift(360), zoom);
    expect([pills(at(30)), at(30).gaps[0].label]).toEqual([[null, null, null, null], '6m']);
    expect([pills(at(15)), at(15).gaps[0].label]).toEqual([[null, '#409', null, null], '6m']);
    expect([pills(at(5)), side(at(5)), at(5).gaps[0].label]).toEqual([
      [null, '#409', '#410', null],
      [null, 'right', 'left', null],
      'Yard 6m 00s',
    ]);
    for (const zoom of zoomSteps) {
      expect(overlaps(at(zoom), (2 * half * pxPerMinute[zoom]) / 60)).toEqual([]);
    }
  });

  it('should show both pills and the longest gap label that fits in a 26 min yard gap', () => {
    const at = (zoom: ZoomStep) => lane(shift(1562), zoom);
    expect([pills(at(30)), at(30).gaps[0].label]).toEqual([
      [null, '#409', '#410', null],
      'Yard 26m',
    ]);
    expect([pills(at(15)), at(15).gaps[0].label]).toEqual([
      [null, '#409', '#410', null],
      'Yard 26m 02s',
    ]);
    expect([pills(at(5)), at(5).gaps[0].label]).toEqual([
      [null, '#409', '#410', null],
      'Yard 26m 02s',
    ]);
    for (const zoom of zoomSteps) {
      expect(overlaps(at(zoom), (2 * half * pxPerMinute[zoom]) / 60)).toEqual([]);
    }
  });

  it('should put the pill of the first service in the free space at the start of the range', () => {
    const list = [yardOut(407, eight - 30), loop(408, eight)];
    for (const zoom of zoomSteps) {
      const first = lane(list, zoom, eight - half, eight + half);
      expect(pills(first)).toEqual(['#407', null]);
      expect(side(first)).toEqual(['left', null]);
      expect((first.bars[0].outside?.left ?? 0) + (first.bars[0].outside?.width ?? 0)).toBe(
        first.bars[0].left - outsideMarginPx,
      );
      expect(overlaps(first, (2 * half * pxPerMinute[zoom]) / 60)).toEqual([]);
    }
  });

  it('should put the pill of the last service in the free space at the end of the range', () => {
    const list = [loop(605, eight + 1200), yardIn(606, eight + 1678)];
    for (const zoom of zoomSteps) {
      const last = lane(list, zoom);
      expect(pills(last)).toEqual([null, '#606']);
      expect(side(last)).toEqual([null, 'right']);
      expect(overlaps(last, (2 * half * pxPerMinute[zoom]) / 60)).toEqual([]);
    }
  });

  it('should keep the pills of two short services in one free space apart', () => {
    const list = [yardOut(201, eight + 600, 90), yardIn(202, eight + 750, 180)];
    const at = (zoom: ZoomStep) => lane(list, zoom);
    expect([pills(at(30)), side(at(30))]).toEqual([
      ['#201', '#202'],
      ['left', 'right'],
    ]);
    expect([pills(at(15)), side(at(15))]).toEqual([
      ['#201', '#202'],
      ['left', 'right'],
    ]);
    expect(pills(at(5))).toEqual([null, null]);
    expect(at(5).bars.map((bar) => bar.label)).toEqual(['#201', '#202']);
    for (const zoom of zoomSteps) {
      expect(overlaps(at(zoom), (2 * half * pxPerMinute[zoom]) / 60)).toEqual([]);
    }
  });

  it('should give the short words of unsaved services the same places', () => {
    const at = (zoom: ZoomStep) => lane(shift(1562, [null, null, null, null]), zoom);
    expect(pills(at(30))).toEqual([null, '→ Yard', 'Yard →', null]);
    expect(pills(at(5))).toEqual([null, '→ Yard', 'Yard →', null]);
    for (const zoom of zoomSteps) {
      expect(overlaps(at(zoom), (2 * half * pxPerMinute[zoom]) / 60)).toEqual([]);
    }
  });
});

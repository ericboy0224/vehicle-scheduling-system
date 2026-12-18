import {
  adjacencyList,
  interlockGroups,
  nodeIds,
  platformIds,
} from '../../domain/generated/track-map';
import {
  areas,
  type BlockDrawing,
  blocks,
  boxes,
  chipHeight,
  fitView,
  junctions,
  mapHeight,
  mapWidth,
  markPoint,
  markGap,
  markRow,
  narrowZoomFloor,
  yardMarkLimit,
  type Point,
  zoomFloor,
  type Rect,
} from './track-map-drawing';

const clearance = 8;
const junctionRadius = 10.5;

const block = (blockId: string) => blocks.find((drawing) => drawing.blockId === blockId);
const box = (nodeId: string) => boxes.find((drawing) => drawing.nodeId === nodeId) as Rect;
const center = (rect: Rect): Point => [rect.x + rect.width / 2, rect.y + rect.height / 2];

function pointToLine([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay];
  const share = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + dx * share), py - (ay + dy * share));
}

function pointToRect([px, py]: Point, rect: Rect): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.width));
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.height));
  return Math.hypot(dx, dy);
}

const corners = (rect: Rect): Point[] => [
  [rect.x, rect.y],
  [rect.x + rect.width, rect.y],
  [rect.x, rect.y + rect.height],
  [rect.x + rect.width, rect.y + rect.height],
];

function lineCrossesRect(a: Point, b: Point, rect: Rect): boolean {
  const steps = 400;
  return Array.from({ length: steps + 1 }, (_, step) => step / steps).some(
    (share) =>
      pointToRect([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share], rect) === 0,
  );
}

function lineToRect(a: Point, b: Point, rect: Rect): number {
  if (lineCrossesRect(a, b, rect)) {
    return 0;
  }
  const [c1, c2, c3, c4] = corners(rect);
  const edges: [Point, Point][] = [
    [c1, c2],
    [c2, c4],
    [c4, c3],
    [c3, c1],
  ];
  return Math.min(
    pointToRect(a, rect),
    pointToRect(b, rect),
    ...edges.flatMap(([start, end]) => [pointToLine(start, a, b), pointToLine(end, a, b)]),
  );
}

function rectToRect(first: Rect, second: Rect): number {
  const dx = Math.max(second.x - (first.x + first.width), 0, first.x - (second.x + second.width));
  const dy = Math.max(second.y - (first.y + first.height), 0, first.y - (second.y + second.height));
  return Math.hypot(dx, dy);
}

const ends = (drawing: BlockDrawing): [Point, Point] => [
  [drawing.x1, drawing.y1],
  [drawing.x2, drawing.y2],
];

const areaLabel = (area: (typeof areas)[number]): Rect =>
  area.kind === 'station'
    ? { x: area.x + area.width / 2 - 20, y: area.y + area.height / 2 - 8, width: 40, height: 26 }
    : { x: area.x + area.width / 2 - 50, y: area.y + 10, width: 100, height: 24 };

describe('track map drawing topology', () => {
  const boxIds = new Set(boxes.map((drawing) => drawing.nodeId));
  const travels = (drawing: BlockDrawing): [string, string][] =>
    drawing.direction === 'both'
      ? [
          [drawing.from, drawing.to],
          [drawing.to, drawing.from],
        ]
      : [[drawing.from, drawing.to]];

  it('should draw every node of the track map once', () => {
    expect([...boxes.map((d) => d.nodeId), ...blocks.map((d) => d.blockId)].sort()).toEqual(
      [...nodeIds].sort(),
    );
    expect(junctions.map((junction) => junction.id)).toEqual(['J1', 'J2', 'J3', 'J4']);
  });

  it('should give the links of the adjacency list and no other link', () => {
    const links = blocks.flatMap((drawing) =>
      travels(drawing).flatMap(([start, end]) => [
        ...(boxIds.has(start) ? [`${start}>${drawing.blockId}`] : []),
        ...(boxIds.has(end)
          ? [`${drawing.blockId}>${end}`]
          : blocks
              .filter((next) => travels(next).some(([nextStart]) => nextStart === end))
              .map((next) => `${drawing.blockId}>${next.blockId}`)),
      ]),
    );
    expect(links.sort()).toEqual(adjacencyList.map(([start, end]) => `${start}>${end}`).sort());
  });

  it('should join the blocks at each junction point as the source image does', () => {
    const joined = (junctionId: string) =>
      blocks
        .filter((drawing) => drawing.from === junctionId || drawing.to === junctionId)
        .map((drawing) => drawing.blockId);
    expect(joined('J1')).toEqual(['B6', 'B7', 'B8']);
    expect(joined('J2')).toEqual(['B9', 'B10', 'B11']);
    expect(joined('J3')).toEqual(['B3', 'B4', 'B5']);
    expect(joined('J4')).toEqual(['B12', 'B13', 'B14']);
  });

  it('should point the arrows of each block tag in its direction of travel', () => {
    for (const drawing of blocks) {
      const leftward = drawing.x2 < drawing.x1;
      const expected = drawing.direction === 'both' ? 2 : 1;
      expect(drawing.arrows).toHaveLength(expected);
      if (drawing.direction !== 'both') {
        expect(drawing.direction).toBe(leftward ? 'left' : 'right');
      }
    }
    expect(blocks.filter((d) => d.direction === 'both').map((d) => d.blockId)).toEqual([
      'B1',
      'B2',
    ]);
    expect(block('B3')?.arrows).toEqual(['1130,80 1144.4,71 1144.4,89']);
    expect(block('B9')?.arrows).toEqual(['385,290 370.6,281 370.6,299']);
  });

  it('should join each line to the middle of a platform side or to a junction point', () => {
    for (const drawing of blocks) {
      for (const [nodeId, [x, y]] of [
        [drawing.from, [drawing.x1, drawing.y1]],
        [drawing.to, [drawing.x2, drawing.y2]],
      ] as const) {
        const junction = junctions.find((candidate) => candidate.id === nodeId);
        if (junction) {
          expect([x, y]).toEqual([junction.x, junction.y]);
          continue;
        }
        const rect = box(nodeId);
        expect(y).toBe(rect.y + rect.height / 2);
        expect([rect.x, rect.x + rect.width]).toContain(x);
      }
    }
  });

  it('should keep the stations, platforms, and yard in the order of the source image', () => {
    const stationIds = areas.filter((area) => area.kind === 'station').map((area) => area.id);
    expect(stationIds).toEqual(['S3', 'S2', 'S1']);
    for (const platformId of platformIds) {
      const station = areas.find((area) => area.id === `S${platformId.charAt(1)}`) as Rect;
      expect(rectToRect(station, box(platformId))).toBe(0);
      expect(box(platformId).y < mapHeight / 2).toBe(platformId.endsWith('A'));
    }
    expect(box('Y').x).toBeGreaterThan(box('P1A').x);
    expect(box('Y').y).toBe(box('P1A').y);
    expect(rectToRect(areas.find((area) => area.kind === 'yard') as Rect, box('Y'))).toBe(0);
  });

  it('should give each block of an interlock group the index of its group', () => {
    const drawn = interlockGroups.map((_, index) =>
      blocks.filter((drawing) => drawing.interlockGroup === index).map((d) => d.blockId),
    );
    expect(drawn).toEqual(interlockGroups.map((group) => [...group]));
    expect(blocks.filter((d) => d.interlockGroup === null).map((d) => d.blockId)).toEqual([
      'B5',
      'B6',
      'B11',
      'B12',
    ]);
  });
});

describe('track map drawing clearance', () => {
  it('should put each block tag on its own line and inside the map', () => {
    for (const drawing of blocks) {
      const [a, b] = ends(drawing);
      expect(pointToLine(center(drawing.tag), a, b)).toBeLessThan(0.1);
      expect(drawing.tag.x).toBeGreaterThanOrEqual(0);
      expect(drawing.tag.y).toBeGreaterThanOrEqual(0);
      expect(drawing.tag.x + drawing.tag.width).toBeLessThanOrEqual(mapWidth);
      expect(drawing.tag.y + drawing.tag.height).toBeLessThanOrEqual(mapHeight);
    }
  });

  it('should keep each block tag 8 map units from every other line, crossing, and junction point', () => {
    for (const drawing of blocks) {
      for (const other of blocks.filter((candidate) => candidate !== drawing)) {
        const distance = lineToRect(...ends(other), drawing.tag);
        expect({ tag: drawing.blockId, line: other.blockId, ok: distance >= clearance }).toEqual({
          tag: drawing.blockId,
          line: other.blockId,
          ok: true,
        });
      }
      for (const junction of junctions) {
        expect(pointToRect([junction.x, junction.y], drawing.tag)).toBeGreaterThanOrEqual(
          clearance + junctionRadius,
        );
      }
    }
  });

  it('should keep each block tag 8 map units from every other tag, box, area, and label', () => {
    const rects = [
      ...blocks.map((drawing) => ({ id: drawing.blockId, rect: drawing.tag })),
      ...boxes.map((drawing) => ({ id: drawing.nodeId, rect: drawing as Rect })),
      ...areas.map((area) => ({ id: `${area.id} label`, rect: areaLabel(area) })),
    ];
    for (const drawing of blocks) {
      for (const other of rects.filter((candidate) => candidate.id !== drawing.blockId)) {
        expect({
          tag: drawing.blockId,
          other: other.id,
          ok: rectToRect(drawing.tag, other.rect) >= clearance,
        }).toEqual({ tag: drawing.blockId, other: other.id, ok: true });
      }
      for (const area of areas) {
        expect(rectToRect(drawing.tag, area)).toBeGreaterThanOrEqual(clearance);
      }
    }
  });

  it('should keep a vehicle mark beside its block tag and off every tag, line, box, and junction point', () => {
    for (const drawing of blocks) {
      const row = markRow(drawing.blockId, 1);
      expect(rectToRect(row, drawing.tag)).toBe(6);
      expect(row.x).toBeGreaterThanOrEqual(0);
      expect(row.y).toBeGreaterThanOrEqual(0);
      expect(row.x + row.width).toBeLessThanOrEqual(mapWidth);
      expect(row.y + row.height).toBeLessThanOrEqual(mapHeight);
      const hits = [
        ...blocks.filter((other) => rectToRect(row, other.tag) === 0).map((other) => other.blockId),
        ...blocks
          .filter((other) => other !== drawing && lineCrossesRect(...ends(other), row))
          .map((other) => `line ${other.blockId}`),
        ...boxes.filter((other) => rectToRect(row, other) === 0).map((other) => other.nodeId),
        ...junctions
          .filter((junction) => pointToRect([junction.x, junction.y], row) < junctionRadius)
          .map((junction) => junction.id),
      ];
      expect({ mark: drawing.blockId, hits }).toEqual({ mark: drawing.blockId, hits: [] });
    }
  });

  it('should keep up to the yard mark limit inside the yard area and off its label', () => {
    const yardArea = areas.find((area) => area.kind === 'yard') as Rect & (typeof areas)[number];
    expect(yardMarkLimit).toBe(12);
    for (let count = 1; count <= yardMarkLimit; count += 1) {
      const row = markRow('Y', count);
      expect(row.x).toBeGreaterThanOrEqual(yardArea.x);
      expect(row.x + row.width).toBeLessThanOrEqual(yardArea.x + yardArea.width);
      expect(row.y + row.height).toBeLessThanOrEqual(yardArea.y + yardArea.height - markGap);
      expect(rectToRect(row, box('Y'))).toBeGreaterThanOrEqual(markGap);
      expect(rectToRect(row, areaLabel(yardArea))).toBeGreaterThan(0);
    }
    expect(markRow('Y', 1)).toEqual({ x: 1778, y: 112, width: 184, height: chipHeight });
    expect(markRow('Y', yardMarkLimit)).toEqual({ x: 1778, y: 112, width: 184, height: 224 });
  });

  it('should put the marks of a platform above a top box and below a bottom box, inside the map', () => {
    expect(markRow('P2A', 1)).toEqual({ x: 718, y: 14, width: 84, height: chipHeight });
    expect(markRow('P2B', 1)).toEqual({ x: 718, y: 322, width: 84, height: chipHeight });
    expect(markRow('P3A', 3).x).toBe(8);
    for (const platformId of platformIds) {
      const row = markRow(platformId, 3);
      expect(row.y).toBeGreaterThanOrEqual(0);
      expect(row.y + row.height).toBeLessThanOrEqual(mapHeight);
      expect(rectToRect(row, box(platformId))).toBe(6);
    }
  });

  it('should put a mark at a box center or along a block from its entry', () => {
    expect(markPoint('P2A')).toEqual([760, 80]);
    expect(markPoint('B5', 'B3', 0.25)).toEqual([1020, 80]);
    expect(markPoint('B1', 'P1A', 0.25)).toEqual([1565, 80]);
    expect(markPoint('B1', 'Y', 0.25)).toEqual([1695, 80]);
    expect(markRow('B4', 1)).toEqual({ x: 978.6, y: 117.6, width: 84, height: chipHeight });
  });
});

describe('track map fit', () => {
  it('should show the whole map at 400 px, below the zoom floor of a wide screen', () => {
    const view = fitView(350, 160);
    expect(view.zoom).toBeCloseTo(0.175);
    expect(view.zoom).toBeLessThan(zoomFloor);
    expect(view.zoom).toBeGreaterThanOrEqual(narrowZoomFloor);
    expect(view.x).toBeCloseTo(0);
    expect(view.x + mapWidth * view.zoom).toBeLessThanOrEqual(350);
    expect(view.y).toBeGreaterThanOrEqual(0);
    expect(view.y + mapHeight * view.zoom).toBeLessThanOrEqual(160);
  });

  it('should keep the fit zoom at or above each floor from 320 px', () => {
    expect(fitView(272, 160).zoom).toBeGreaterThanOrEqual(narrowZoomFloor);
    expect(fitView(552, 552 * (mapHeight / mapWidth)).zoom).toBeGreaterThanOrEqual(zoomFloor);
  });

  it('should fit by height on a short canvas and center the map', () => {
    expect(fitView(2000, 180)).toEqual({ x: 500, y: 0, zoom: 0.5 });
  });
});

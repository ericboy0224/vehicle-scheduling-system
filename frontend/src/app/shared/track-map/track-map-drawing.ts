import { adjacencyList, blockIds, platformIds, yardId } from '../../domain/generated/track-map';

type Point = readonly [number, number];

export const mapWidth = 2000;
export const mapHeight = 347;

const boxHeight = 48;
const sideOffset = 12;
const arrowLength = 26;
const chipWidth = 84;
const chipGap = 8;
const mapMargin = 8;
const yardRowMax = 3;
const yardColumns = 2;

const boxCenters: Readonly<Record<string, Point>> = {
  Y: [1888, 68],
  P1A: [1378, 68],
  P1B: [1378, 280],
  P2A: [752, 68],
  P2B: [752, 280],
  P3A: [125, 68],
  P3B: [125, 280],
};
const boxSides: Readonly<Record<string, Point>> = {
  Y: [1790, 1985],
  P1A: [1280, 1476],
  P1B: [1280, 1476],
  P2A: [654, 850],
  P2B: [654, 850],
  P3A: [28, 223],
  P3B: [28, 223],
};
const junctionPoints: Readonly<Record<string, Point>> = {
  J1: [437, 68],
  J2: [432, 281],
  J3: [1066, 68],
  J4: [1071, 279],
};
const blockEnds: Readonly<Record<string, readonly [string, string]>> = {
  B1: ['P1A', 'Y'],
  B2: ['P1B', 'Y'],
  B3: ['P1A', 'J3'],
  B4: ['P1B', 'J3'],
  B5: ['J3', 'P2A'],
  B6: ['P2A', 'J1'],
  B7: ['J1', 'P3A'],
  B8: ['J1', 'P3B'],
  B9: ['P3B', 'J2'],
  B10: ['P3A', 'J2'],
  B11: ['J2', 'P2B'],
  B12: ['P2B', 'J4'],
  B13: ['J4', 'P1A'],
  B14: ['J4', 'P1B'],
};
const labelPositions: Readonly<Record<string, number>> = {
  B4: 0.88,
  B8: 0.85,
  B10: 0.85,
  B13: 0.88,
};

export interface BoxDrawing {
  nodeId: string;
  kind: 'yard' | 'platform';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface JunctionDrawing {
  id: string;
  x: number;
  y: number;
}

export interface BlockDrawing {
  blockId: string;
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  labelX: number;
  labelY: number;
  arrowEnd: string;
  arrowStart: string | null;
}

export interface StationDrawing {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const stations: readonly StationDrawing[] = [
  { id: 'S3', x: 15, y: 13, width: 224, height: 320 },
  { id: 'S2', x: 640, y: 13, width: 224, height: 320 },
  { id: 'S1', x: 1267, y: 13, width: 224, height: 320 },
];

export const boxes: readonly BoxDrawing[] = [yardId, ...platformIds].map((nodeId) => {
  const [left, right] = boxSides[nodeId];
  return {
    nodeId,
    kind: nodeId === yardId ? 'yard' : 'platform',
    x: left,
    y: boxCenters[nodeId][1] - boxHeight / 2,
    width: right - left,
    height: boxHeight,
  };
});

export const junctions: readonly JunctionDrawing[] = Object.entries(junctionPoints).map(
  ([id, [x, y]]) => ({ id, x, y }),
);

const pointOf = (id: string): Point => boxCenters[id] ?? junctionPoints[id];

function endPoint(from: string, to: string): Point {
  const [x, y] = pointOf(from);
  const sides = boxSides[from];
  if (!sides) {
    return [x, y];
  }
  const [toX, toY] = pointOf(to);
  const offset = toY === y ? 0 : toY > y ? sideOffset : -sideOffset;
  return [toX > x ? sides[1] : sides[0], y + offset];
}

function arrow([fromX, fromY]: Point, [tipX, tipY]: Point): string {
  const length = Math.hypot(tipX - fromX, tipY - fromY);
  const [unitX, unitY] = [(tipX - fromX) / length, (tipY - fromY) / length];
  const [baseX, baseY] = [tipX - unitX * arrowLength, tipY - unitY * arrowLength];
  const half = arrowLength / 2;
  return [
    [tipX, tipY],
    [baseX - unitY * half, baseY + unitX * half],
    [baseX + unitY * half, baseY - unitX * half],
  ]
    .map((point) => point.map((value) => Math.round(value * 10) / 10).join(','))
    .join(' ');
}

const isTwoWay = (blockId: string, from: string): boolean =>
  adjacencyList.some(([start, end]) => start === blockId && end === from);

export const blocks: readonly BlockDrawing[] = blockIds.map((blockId) => {
  const [from, to] = blockEnds[blockId];
  const start = endPoint(from, to);
  const end = endPoint(to, from);
  const position = labelPositions[blockId] ?? 0.5;
  return {
    blockId,
    from,
    to,
    x1: start[0],
    y1: start[1],
    x2: end[0],
    y2: end[1],
    labelX: start[0] + (end[0] - start[0]) * position,
    labelY: start[1] + (end[1] - start[1]) * position,
    arrowEnd: arrow(start, end),
    arrowStart: isTwoWay(blockId, from) ? arrow(end, start) : null,
  };
});

export function markPoint(nodeId: string, fromNodeId?: string, fraction = 0.5): Point {
  const block = blocks.find((candidate) => candidate.blockId === nodeId);
  if (!block) {
    return pointOf(nodeId);
  }
  const share = fromNodeId === block.to ? 1 - fraction : fraction;
  return [block.x1 + (block.x2 - block.x1) * share, block.y1 + (block.y2 - block.y1) * share];
}

export const markRowWidth = (count: number): number => count * chipWidth + (count - 1) * chipGap;

export interface MarkLayout {
  above: boolean;
  left: number;
  width: number;
}

export function markLayout(nodeId: string, x: number, y: number, count: number): MarkLayout {
  if (nodeId === yardId && count > yardRowMax) {
    const width = markRowWidth(yardColumns);
    return { above: false, left: -width / 2, width };
  }
  const width = markRowWidth(count);
  const left = Math.min(Math.max(-width / 2, mapMargin - x), mapWidth - mapMargin - x - width);
  return { above: y < mapHeight / 2, left, width };
}

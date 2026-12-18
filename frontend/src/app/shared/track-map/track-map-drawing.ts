import { blockIds, platformIds, yardId } from '../../domain/generated/track-map';
import { interlockGroupOf } from '../../domain/track-graph';

export type Point = readonly [number, number];

export const mapWidth = 2000;
export const mapHeight = 360;
export const zoomFloor = 0.2;
export const narrowZoomFloor = 0.1;

export function fitView(width: number, height: number): { x: number; y: number; zoom: number } {
  const zoom = Math.min(width / mapWidth, height / mapHeight);
  return { x: (width - mapWidth * zoom) / 2, y: (height - mapHeight * zoom) / 2, zoom };
}

export const tagWidth = 112;
export const tagHeight = 44;
export const chipWidth = 84;
export const chipHeight = 34;
export const chipGap = 8;
export const markGap = 6;

const boxWidth = 220;
const boxHeight = 52;
const areaPadding = 10;
const areaTop = 16;
const topRow = 80;
const bottomRow = 290;
const mapMargin = 8;
const arrowSize = 9;
const arrowInset = 20;
const yardMarkInset = 18;
const yardMarkTop = 6;
export const yardMarkLimit = 12;
export const yardMarkGap = { row: 4, column: 16 };
const yardColumnStep = chipWidth + yardMarkGap.column;
const yardRowStep = chipHeight + yardMarkGap.row;

const boxLefts: Readonly<Record<string, number>> = {
  Y: 1760,
  P1A: 1280,
  P1B: 1280,
  P2A: 650,
  P2B: 650,
  P3A: 20,
  P3B: 20,
};
const boxRows: Readonly<Record<string, number>> = {
  Y: topRow,
  P1A: topRow,
  P1B: bottomRow,
  P2A: topRow,
  P2B: bottomRow,
  P3A: topRow,
  P3B: bottomRow,
};
const junctionPoints: Readonly<Record<string, Point>> = {
  J1: [440, topRow],
  J2: [440, bottomRow],
  J3: [1070, topRow],
  J4: [1070, bottomRow],
};
const stationLefts: Readonly<Record<string, number>> = { S3: 20, S2: 650, S1: 1280 };

export type MarkSide = 'above' | 'below' | 'left' | 'right';

interface BlockSource {
  ends: readonly [string, string];
  twoWay: boolean;
  tagAt: number;
  markSide: MarkSide;
}

const blockSources: Readonly<Record<string, BlockSource>> = {
  B1: { ends: ['P1A', 'Y'], twoWay: true, tagAt: 0.46, markSide: 'above' },
  B2: { ends: ['P1B', 'Y'], twoWay: true, tagAt: 0.5, markSide: 'below' },
  B3: { ends: ['P1A', 'J3'], twoWay: false, tagAt: 0.5, markSide: 'above' },
  B4: { ends: ['P1B', 'J3'], twoWay: false, tagAt: 0.74, markSide: 'left' },
  B5: { ends: ['J3', 'P2A'], twoWay: false, tagAt: 0.5, markSide: 'above' },
  B6: { ends: ['P2A', 'J1'], twoWay: false, tagAt: 0.5, markSide: 'above' },
  B7: { ends: ['J1', 'P3A'], twoWay: false, tagAt: 0.5, markSide: 'above' },
  B8: { ends: ['J1', 'P3B'], twoWay: false, tagAt: 0.26, markSide: 'right' },
  B9: { ends: ['P3B', 'J2'], twoWay: false, tagAt: 0.5, markSide: 'below' },
  B10: { ends: ['P3A', 'J2'], twoWay: false, tagAt: 0.74, markSide: 'right' },
  B11: { ends: ['J2', 'P2B'], twoWay: false, tagAt: 0.5, markSide: 'below' },
  B12: { ends: ['P2B', 'J4'], twoWay: false, tagAt: 0.5, markSide: 'below' },
  B13: { ends: ['J4', 'P1A'], twoWay: false, tagAt: 0.26, markSide: 'left' },
  B14: { ends: ['J4', 'P1B'], twoWay: false, tagAt: 0.5, markSide: 'below' },
};

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BoxDrawing extends Rect {
  nodeId: string;
  kind: 'yard' | 'platform';
}

export interface AreaDrawing extends Rect {
  id: string;
  kind: 'station' | 'yard';
  label: string;
}

export interface JunctionDrawing {
  id: string;
  x: number;
  y: number;
}

export type Direction = 'left' | 'right' | 'both';

export interface BlockDrawing {
  blockId: string;
  from: string;
  to: string;
  direction: Direction;
  interlockGroup: number | null;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tag: Rect;
  arrows: readonly string[];
  labelX: number;
  labelY: number;
  markSide: MarkSide;
}

const round = (value: number): number => Math.round(value * 10) / 10;

export const boxes: readonly BoxDrawing[] = [yardId, ...platformIds].map((nodeId) => ({
  nodeId,
  kind: nodeId === yardId ? 'yard' : 'platform',
  x: boxLefts[nodeId],
  y: boxRows[nodeId] - boxHeight / 2,
  width: boxWidth,
  height: boxHeight,
}));

const area = (id: string, kind: AreaDrawing['kind'], left: number, label: string): AreaDrawing => ({
  id,
  kind,
  label,
  x: left - areaPadding,
  y: areaTop,
  width: boxWidth + 2 * areaPadding,
  height: mapHeight - 2 * areaTop,
});

export const areas: readonly AreaDrawing[] = [
  ...Object.entries(stationLefts).map(([id, left]) => area(id, 'station', left, id)),
  area(yardId, 'yard', boxLefts[yardId], 'Yard area'),
];

export const junctions: readonly JunctionDrawing[] = Object.entries(junctionPoints).map(
  ([id, [x, y]]) => ({ id, x, y }),
);

const centerOf = (nodeId: string): Point =>
  junctionPoints[nodeId] ?? [boxLefts[nodeId] + boxWidth / 2, boxRows[nodeId]];

function endPoint(nodeId: string, otherId: string): Point {
  const junction = junctionPoints[nodeId];
  if (junction) {
    return junction;
  }
  const left = boxLefts[nodeId];
  return [centerOf(otherId)[0] > centerOf(nodeId)[0] ? left + boxWidth : left, boxRows[nodeId]];
}

function arrow(x: number, y: number, side: 'left' | 'right'): string {
  const tip = side === 'left' ? -arrowSize : arrowSize;
  const base = -tip * 0.6;
  return [
    [x + tip, y],
    [x + base, y - arrowSize],
    [x + base, y + arrowSize],
  ]
    .map((point) => point.map(round).join(','))
    .join(' ');
}

export const blocks: readonly BlockDrawing[] = blockIds.map((blockId) => {
  const { ends, twoWay, tagAt, markSide } = blockSources[blockId];
  const [from, to] = ends;
  const [x1, y1] = endPoint(from, to);
  const [x2, y2] = endPoint(to, from);
  const direction: Direction = twoWay ? 'both' : x2 > x1 ? 'right' : 'left';
  const centerX = round(x1 + (x2 - x1) * tagAt);
  const centerY = round(y1 + (y2 - y1) * tagAt);
  const tag = {
    x: round(centerX - tagWidth / 2),
    y: round(centerY - tagHeight / 2),
    width: tagWidth,
    height: tagHeight,
  };
  const arrows = [
    ...(direction === 'right' ? [] : [arrow(tag.x + arrowInset, centerY, 'left')]),
    ...(direction === 'left' ? [] : [arrow(tag.x + tagWidth - arrowInset, centerY, 'right')]),
  ];
  const shift = { left: arrowSize, right: -arrowSize, both: 0 }[direction];
  return {
    blockId,
    from,
    to,
    direction,
    interlockGroup: interlockGroupOf(blockId),
    x1,
    y1,
    x2,
    y2,
    tag,
    arrows,
    labelX: round(centerX + shift),
    labelY: round(centerY + 10),
    markSide,
  };
});

const blockById = new Map(blocks.map((block) => [block.blockId, block]));
const boxById = new Map(boxes.map((box) => [box.nodeId, box]));

export function markPoint(nodeId: string, fromNodeId?: string, fraction = 0.5): Point {
  const block = blockById.get(nodeId);
  if (!block) {
    return centerOf(nodeId);
  }
  const share = fromNodeId === block.to ? 1 - fraction : fraction;
  return [
    round(block.x1 + (block.x2 - block.x1) * share),
    round(block.y1 + (block.y2 - block.y1) * share),
  ];
}

export const markRowWidth = (count: number): number => count * chipWidth + (count - 1) * chipGap;

export function markRow(nodeId: string, count: number): Rect {
  const width = markRowWidth(count);
  const block = blockById.get(nodeId);
  if (block) {
    const { tag } = block;
    const centerX = tag.x + tag.width / 2;
    const middleY = tag.y + tag.height / 2 - chipHeight / 2;
    const place: Record<MarkSide, Point> = {
      above: [centerX - width / 2, tag.y - markGap - chipHeight],
      below: [centerX - width / 2, tag.y + tag.height + markGap],
      left: [tag.x - markGap - width, middleY],
      right: [tag.x + tag.width + markGap, middleY],
    };
    const [x, y] = place[block.markSide];
    return { x: round(x), y: round(y), width, height: chipHeight };
  }
  const box = boxById.get(nodeId) as BoxDrawing;
  if (box.kind === 'yard') {
    const rows = Math.ceil(count / 2);
    return {
      x: box.x + yardMarkInset,
      y: box.y + box.height + yardMarkTop,
      width: yardColumnStep + chipWidth,
      height: (rows - 1) * yardRowStep + chipHeight,
    };
  }
  const centerX = box.x + box.width / 2;
  const x = Math.min(Math.max(centerX - width / 2, mapMargin), mapWidth - mapMargin - width);
  const y =
    box.y + box.height / 2 < mapHeight / 2
      ? box.y - markGap - chipHeight
      : box.y + box.height + markGap;
  return { x, y, width, height: chipHeight };
}

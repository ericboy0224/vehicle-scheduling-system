import { blocks, boxes, junctions } from './track-map-drawing';

describe('track map drawing', () => {
  const block = (blockId: string) => blocks.find((drawing) => drawing.blockId === blockId);

  it('should draw the yard and each platform as a box', () => {
    expect(boxes.map((box) => box.nodeId)).toEqual(['Y', 'P1A', 'P1B', 'P2A', 'P2B', 'P3A', 'P3B']);
    expect(boxes[0]).toEqual({ nodeId: 'Y', kind: 'yard', x: 1790, y: 44, width: 195, height: 48 });
    expect(junctions).toHaveLength(4);
  });

  it('should draw each block between the sides of its boxes', () => {
    expect(block('B1')).toMatchObject({ x1: 1476, y1: 68, x2: 1790, y2: 68 });
    expect(block('B2')).toMatchObject({ x1: 1476, y1: 268, x2: 1790, y2: 80 });
    expect(block('B5')).toMatchObject({ x1: 1066, y1: 68, x2: 850, y2: 68 });
  });

  it('should give a start arrow only to a two-way block', () => {
    expect(blocks.filter((drawing) => drawing.arrowStart !== null).map((d) => d.blockId)).toEqual([
      'B1',
      'B2',
    ]);
    expect(block('B1')?.arrowEnd).toBe('1790,68 1764,81 1764,55');
  });
});

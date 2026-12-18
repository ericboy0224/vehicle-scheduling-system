import { blocks, boxes, junctions, markLayout, markPoint } from './track-map-drawing';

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

  it('should place a mark at a box center or along a block from its entry', () => {
    expect(markPoint('P2A')).toEqual([752, 68]);
    expect(markPoint('B5', 'B3', 0.25)).toEqual([1012, 68]);
    expect(markPoint('B1', 'P1A', 0.25)).toEqual([1554.5, 68]);
    expect(markPoint('B1', 'Y', 0.25)).toEqual([1711.5, 68]);
  });

  it('should keep one row of marks for up to 3 vehicles and stack more below the yard', () => {
    expect(markLayout('P2A', 752, 68, 1)).toEqual({ above: true, left: -42, width: 84 });
    expect(markLayout('Y', 1888, 68, 2)).toEqual({ above: true, left: -88, width: 176 });
    expect(markLayout('Y', 1888, 68, 3)).toEqual({ above: true, left: -164, width: 268 });
    expect(markLayout('Y', 1888, 68, 8)).toEqual({ above: false, left: -88, width: 176 });
    expect(markLayout('P3B', 125, 280, 3)).toEqual({ above: false, left: -117, width: 268 });
  });
});

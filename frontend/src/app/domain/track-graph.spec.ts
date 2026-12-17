import {
  isBlock,
  isPlatform,
  isYard,
  nextNodeIds,
  nodeIds,
  stationIds,
  stationOf,
} from './track-graph';

describe('track graph', () => {
  it('should offer every node for the first node of a path', () => {
    expect(nextNodeIds(null)).toEqual(nodeIds);
    expect(nodeIds).toHaveLength(21);
  });

  it('should offer only the links of the adjacency list', () => {
    expect(nextNodeIds('Y')).toEqual(['B1', 'B2']);
    expect(nextNodeIds('B1')).toEqual(['P1A', 'Y']);
    expect(nextNodeIds('P2B')).toEqual(['B12']);
    expect(nextNodeIds('B12')).toEqual(['B13', 'B14']);
  });

  it('should not offer a one-way link backwards', () => {
    expect(nextNodeIds('B5')).toEqual(['P2A']);
    expect(nextNodeIds('B3')).not.toContain('P1A');
  });

  it('should name the kind of each node', () => {
    expect(isYard('Y')).toBe(true);
    expect(isPlatform('P3B')).toBe(true);
    expect(isPlatform('B3')).toBe(false);
    expect(isBlock('B14')).toBe(true);
    expect(isBlock('Y')).toBe(false);
  });

  it('should give each platform its station', () => {
    expect(stationIds).toEqual(['S1', 'S2', 'S3']);
    expect(['P1A', 'P1B', 'P2B', 'P3A'].map(stationOf)).toEqual(['S1', 'S1', 'S2', 'S3']);
  });
});

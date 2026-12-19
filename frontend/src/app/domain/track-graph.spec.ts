import { blockIds } from './generated/track-map';
import {
  blockLinks,
  interlockGroupOf,
  isBlock,
  isPlatform,
  isYard,
  nextNodeIds,
  nodeKind,
  nodeIds,
  stationIds,
  stationOf,
} from './track-graph';

describe('track graph', () => {
  it('should name the kind of each node', () => {
    expect(['Y', 'P1A', 'B7'].map(nodeKind)).toEqual(['yard', 'platform', 'block']);
  });

  it('should offer only the yard and the platforms for the first node of a path', () => {
    expect(nextNodeIds([])).toEqual(['Y', 'P1A', 'P1B', 'P2A', 'P2B', 'P3A', 'P3B']);
    expect(nodeIds).toHaveLength(21);
  });

  it('should offer only the links of the adjacency list', () => {
    expect(nextNodeIds(['Y'])).toEqual(['B1', 'B2']);
    expect(nextNodeIds(['Y', 'B1'])).toEqual(['P1A', 'Y']);
    expect(nextNodeIds(['P2B'])).toEqual(['B12']);
    expect(nextNodeIds(['P2B', 'B12'])).toEqual(['B13', 'B14']);
  });

  it('should read only the last node of a path', () => {
    expect(nextNodeIds(['Y', 'B1', 'P1A', 'B1'])).toEqual(nextNodeIds(['B1']));
  });

  it('should not offer a one-way link backwards', () => {
    expect(nextNodeIds(['B5'])).toEqual(['P2A']);
    expect(nextNodeIds(['P1A', 'B3'])).not.toContain('P1A');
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

  it('should write the links of each block from the adjacency list', () => {
    expect(blockLinks('B1')).toBe('Y ↔ P1A');
    expect(blockLinks('B2')).toBe('Y ↔ P1B');
    expect(blockLinks('B3')).toBe('P1A → B5');
    expect(blockLinks('B5')).toBe('B3, B4 → P2A');
    expect(blockLinks('B6')).toBe('P2A → B7, B8');
    expect(blockLinks('B12')).toBe('P2B → B13, B14');
  });

  it('should give each block its interlock group or none', () => {
    expect(blockIds.map(interlockGroupOf)).toEqual([
      0,
      0,
      1,
      1,
      null,
      null,
      2,
      2,
      2,
      2,
      null,
      null,
      1,
      1,
    ]);
  });
});

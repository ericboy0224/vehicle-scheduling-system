import {
  adjacencyList,
  blockIds,
  interlockGroups,
  type NodeId,
  nodeIds,
  platformIds,
  yardId,
} from './generated/track-map';

export { type NodeId, nodeIds };

const platformIdSet: ReadonlySet<string> = new Set(platformIds);
const blockIdSet: ReadonlySet<string> = new Set(blockIds);

export const isYard = (nodeId: string): boolean => nodeId === yardId;
export const isPlatform = (nodeId: string): boolean => platformIdSet.has(nodeId);
export const isBlock = (nodeId: string): boolean => blockIdSet.has(nodeId);

export type NodeKind = 'yard' | 'platform' | 'block';

export function nodeKind(nodeId: string): NodeKind {
  if (isYard(nodeId)) {
    return 'yard';
  }
  return isPlatform(nodeId) ? 'platform' : 'block';
}

export const stationOf = (platformId: string): string => `S${platformId.charAt(1)}`;
export const stationIds: readonly string[] = [...new Set(platformIds.map(stationOf))];

export function nextNodeIds(path: readonly string[]): readonly NodeId[] {
  const lastNodeId = path.at(-1);
  if (lastNodeId === undefined) {
    return nodeIds.filter((nodeId) => !isBlock(nodeId));
  }
  return adjacencyList.filter(([start]) => start === lastNodeId).map(([, end]) => end);
}

const inNodeOrder = (ids: readonly string[]): string[] =>
  nodeIds.filter((nodeId) => ids.includes(nodeId));

export function blockLinks(blockId: string): string {
  const starts = inNodeOrder(
    adjacencyList.filter(([, end]) => end === blockId).map(([start]) => start),
  );
  const ends = inNodeOrder(
    adjacencyList.filter(([start]) => start === blockId).map(([, end]) => end),
  );
  if (starts.join() === ends.join()) {
    return starts.join(' ↔ ');
  }
  return `${starts.join(', ')} → ${ends.join(', ')}`;
}

export function interlockGroupOf(blockId: string): number | null {
  const index = interlockGroups.findIndex((group) => group.some((member) => member === blockId));
  return index < 0 ? null : index;
}

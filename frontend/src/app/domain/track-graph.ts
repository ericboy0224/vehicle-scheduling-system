import {
  adjacencyList,
  blockIds,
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
    return nodeIds;
  }
  return adjacencyList.filter(([start]) => start === lastNodeId).map(([, end]) => end);
}

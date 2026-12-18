export const yardId = 'Y';
export const platformIds = ['P1A', 'P1B', 'P2A', 'P2B', 'P3A', 'P3B'] as const;
export const blockIds = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11', 'B12', 'B13', 'B14'] as const;
export const nodeIds = [yardId, ...platformIds, ...blockIds] as const;
export type NodeId = (typeof nodeIds)[number];
export const adjacencyList: readonly (readonly [NodeId, NodeId])[] = [
  ['B1', 'P1A'],
  ['B1', 'Y'],
  ['B2', 'P1B'],
  ['B2', 'Y'],
  ['B3', 'B5'],
  ['B4', 'B5'],
  ['B5', 'P2A'],
  ['B6', 'B7'],
  ['B6', 'B8'],
  ['B7', 'P3A'],
  ['B8', 'P3B'],
  ['B9', 'B11'],
  ['B10', 'B11'],
  ['B11', 'P2B'],
  ['B12', 'B13'],
  ['B12', 'B14'],
  ['B13', 'P1A'],
  ['B14', 'P1B'],
  ['P1A', 'B1'],
  ['P1A', 'B3'],
  ['P1B', 'B2'],
  ['P1B', 'B4'],
  ['P2A', 'B6'],
  ['P2B', 'B12'],
  ['P3A', 'B10'],
  ['P3B', 'B9'],
  ['Y', 'B1'],
  ['Y', 'B2'],
];
export const interlockGroups: readonly (readonly NodeId[])[] = [
  ['B1', 'B2'],
  ['B3', 'B4', 'B13', 'B14'],
  ['B7', 'B8', 'B9', 'B10'],
];
export const startBatteryLevel = 80;
export const maxBatteryLevel = 100;
export const lowBatteryThreshold = 30;
export const departureMinimum = 80;

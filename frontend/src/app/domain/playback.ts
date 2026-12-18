import { yardId } from './generated/track-map';
import { isBlock } from './track-graph';

export interface TimelineInterval {
  readonly node_id: string;
  readonly start_s: number;
  readonly end_s: number;
  readonly service_id: number | null;
}

export interface TimelineBatteryLevel {
  readonly time_s: number;
  readonly level: number;
}

export interface TimelineVehicle {
  readonly vehicle_id: string;
  readonly occupancy_intervals: readonly TimelineInterval[];
  readonly battery_levels: readonly TimelineBatteryLevel[];
}

export interface TimelineConflict {
  readonly start_s: number;
  readonly end_s: number;
}

export interface PlaybackRange {
  readonly startS: number;
  readonly endS: number;
}

export type Activity = 'service' | 'idle' | 'charging' | 'yard';

export interface VehicleState {
  readonly vehicleId: string;
  readonly nodeId: string;
  readonly fromNodeId: string | null;
  readonly fraction: number | null;
  readonly serviceId: number | null;
  readonly activity: Activity;
  readonly batteryLevel: number;
}

export const playbackSpeeds = [10, 60, 300] as const;
export type PlaybackSpeed = (typeof playbackSpeeds)[number];
export const defaultSpeed: PlaybackSpeed = 60;

export const lastSecondS = 86399;

export function playbackRange(
  vehicles: readonly TimelineVehicle[],
  conflicts: readonly TimelineConflict[] = [],
): PlaybackRange | null {
  const intervals = vehicles
    .flatMap((vehicle) => vehicle.occupancy_intervals)
    .filter((interval) => interval.service_id !== null);
  if (intervals.length === 0) {
    return null;
  }
  return {
    startS: Math.min(
      ...intervals.map((interval) => interval.start_s),
      ...conflicts.map((conflict) => Math.min(conflict.start_s, lastSecondS)),
    ),
    endS: Math.max(
      ...intervals.map((interval) => interval.end_s),
      ...conflicts.map((conflict) => Math.min(conflict.end_s, lastSecondS)),
    ),
  };
}

export function isInside(range: PlaybackRange, timeS: number): boolean {
  return range.startS <= timeS && timeS <= range.endS;
}

export function clampTime(range: PlaybackRange, timeS: number): number {
  return Math.min(Math.max(timeS, range.startS), range.endS);
}

export function openingTime(range: PlaybackRange, nowS: number): number {
  return isInside(range, nowS) ? nowS : range.startS;
}

function lastIndexAtOrBefore<T>(items: readonly T[], timeS: number, timeOf: (item: T) => number) {
  let low = 0;
  let high = items.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (timeOf(items[middle]) <= timeS) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}

export function vehicleStateAt(vehicle: TimelineVehicle, timeS: number): VehicleState {
  const intervals = vehicle.occupancy_intervals;
  const levels = vehicle.battery_levels;
  const index = Math.max(
    lastIndexAtOrBefore(intervals, timeS, (interval) => interval.start_s),
    0,
  );
  const interval = intervals[index];
  const levelIndex = lastIndexAtOrBefore(levels, timeS, (level) => level.time_s);
  const batteryLevel = levels[Math.max(levelIndex, 0)].level;
  const span = interval.end_s - interval.start_s;
  const next = levels[levelIndex + 1];
  const charging = next !== undefined && next.time_s <= interval.end_s && next.level > batteryLevel;
  const atYard = interval.node_id === yardId;
  return {
    vehicleId: vehicle.vehicle_id,
    nodeId: interval.node_id,
    fromNodeId: index > 0 ? intervals[index - 1].node_id : null,
    fraction:
      isBlock(interval.node_id) && span > 0
        ? Math.min(Math.max((timeS - interval.start_s) / span, 0), 1)
        : null,
    serviceId: interval.service_id,
    activity:
      interval.service_id !== null ? 'service' : !atYard ? 'idle' : charging ? 'charging' : 'yard',
    batteryLevel,
  };
}

export function activeConflicts<T extends TimelineConflict>(
  conflicts: readonly T[],
  timeS: number,
): T[] {
  return conflicts.filter((conflict) =>
    conflict.start_s === conflict.end_s
      ? timeS === conflict.start_s
      : conflict.start_s <= timeS && timeS < conflict.end_s,
  );
}

export function nextPlaybackTime(
  range: PlaybackRange,
  timeS: number,
  elapsedS: number,
  speed: number,
): number {
  return Math.min(timeS + elapsedS * speed, range.endS);
}

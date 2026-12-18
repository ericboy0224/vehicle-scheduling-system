export interface TimeRange {
  readonly startS: number;
  readonly endS: number;
}

export function isInside(range: TimeRange, timeS: number): boolean {
  return range.startS <= timeS && timeS <= range.endS;
}

export function clampTime(range: TimeRange, timeS: number): number {
  return Math.min(Math.max(timeS, range.startS), range.endS);
}

import { clampTime, isInside } from './time-range';

describe('time range', () => {
  const range = { startS: 100, endS: 200 };

  it('should hold the start, the end, and each time between them', () => {
    expect([50, 100, 150, 200, 250].map((timeS) => isInside(range, timeS))).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
  });

  it('should clamp a time to the range', () => {
    expect(clampTime(range, 250)).toBe(200);
    expect(clampTime(range, 50)).toBe(100);
    expect(clampTime(range, 150)).toBe(150);
  });
});

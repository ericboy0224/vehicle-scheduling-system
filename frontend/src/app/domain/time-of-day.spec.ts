import {
  clock,
  duration,
  hourMinute,
  intervalText,
  minuteOfDay,
  secondsOfDay,
  timeOfDay,
} from './time-of-day';

describe('time of day', () => {
  it('should show seconds from 00:00 as a clock time', () => {
    expect(clock(0)).toBe('00:00:00');
    expect(clock(28830)).toBe('08:00:30');
    expect(clock(86399)).toBe('23:59:59');
  });

  it('should show seconds from 00:00 as hours and minutes', () => {
    expect(hourMinute(28830)).toBe('08:00');
    expect(hourMinute(86399)).toBe('23:59');
  });

  it('should show an interval in minutes and seconds', () => {
    expect(intervalText(140)).toBe('2 min 20 s');
    expect(intervalText(300)).toBe('5 min 0 s');
  });

  it('should write each duration in minutes and two-digit seconds', () => {
    expect([duration(540), duration(510), duration(5)]).toEqual(['9m 00s', '8m 30s', '0m 05s']);
  });

  it('should turn a date into seconds or minutes of the day and back', () => {
    const time = timeOfDay(30_645);
    expect([time.getHours(), time.getMinutes(), time.getSeconds()]).toEqual([8, 30, 45]);
    expect(secondsOfDay(time)).toBe(30_645);
    expect(minuteOfDay(time)).toBe(30_600);
    expect([secondsOfDay(null), secondsOfDay(new Date(Number.NaN)), minuteOfDay(null)]).toEqual([
      null,
      null,
      null,
    ]);
  });
});

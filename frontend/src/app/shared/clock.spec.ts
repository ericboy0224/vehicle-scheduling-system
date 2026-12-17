import { clock } from './clock';

describe('clock', () => {
  it('should show seconds from 00:00 as a clock time', () => {
    expect(clock(0)).toBe('00:00:00');
    expect(clock(28830)).toBe('08:00:30');
    expect(clock(86399)).toBe('23:59:59');
  });
});

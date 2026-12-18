import { type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, timer } from 'rxjs';
import { secondsOfDay } from '../domain/time-of-day';

export { clock, duration, hourMinute, intervalText } from '../domain/time-of-day';

export function secondsNow(): number {
  return secondsOfDay(new Date()) ?? 0;
}

export function currentTime(intervalMs: number): Signal<number> {
  return toSignal(timer(intervalMs, intervalMs).pipe(map(secondsNow)), {
    initialValue: secondsNow(),
  });
}

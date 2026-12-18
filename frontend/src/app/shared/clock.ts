import { type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, timer } from 'rxjs';

const twoDigits = (value: number) => String(value).padStart(2, '0');

export function clock(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map(twoDigits)
    .join(':');
}

export function hourMinute(seconds: number): string {
  return clock(seconds).slice(0, 5);
}

export function secondsNow(): number {
  const now = new Date();
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

export function currentTime(intervalMs: number): Signal<number> {
  return toSignal(timer(intervalMs, intervalMs).pipe(map(secondsNow)), {
    initialValue: secondsNow(),
  });
}

export function intervalText(seconds: number): string {
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function duration(seconds: number): string {
  const rest = seconds % 60;
  const minutes = `${Math.floor(seconds / 60)}m`;
  return rest ? `${minutes} ${twoDigits(rest)}s` : minutes;
}

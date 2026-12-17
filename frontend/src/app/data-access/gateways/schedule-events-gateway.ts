import { Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { asyncScheduler, Observable, retry, throttleTime } from 'rxjs';
import { apiBaseUrl } from '../../core/api-base-url';

export const readIntervalMs = 400;
export const reconnectDelayMs = 3000;

function scheduleVersions(): Observable<string> {
  return new Observable<string>((subscriber) => {
    const source = new EventSource(`${apiBaseUrl}/events`);
    source.addEventListener('schedule_changed', (event) => subscriber.next(event.data));
    source.addEventListener('error', () => {
      if (source.readyState === EventSource.CLOSED) {
        subscriber.error(new Error('The schedule event stream closed.'));
      }
    });
    return () => source.close();
  });
}

@Injectable({ providedIn: 'root' })
export class ScheduleEventsGateway {
  readonly version = toSignal(
    scheduleVersions().pipe(
      retry({ delay: reconnectDelayMs }),
      throttleTime(readIntervalMs, asyncScheduler, { leading: true, trailing: true }),
    ),
  );
}

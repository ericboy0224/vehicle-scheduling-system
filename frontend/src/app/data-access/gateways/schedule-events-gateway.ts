import { Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { asyncScheduler, Observable, retry, throttleTime } from 'rxjs';
import { apiBaseUrl } from '../../core/api-base-url';

export const readIntervalMs = 400;
export const reconnectDelayMs = 3000;

function scheduleVersions(onOpen: () => void, onError: () => void): Observable<string> {
  return new Observable<string>((subscriber) => {
    const source = new EventSource(`${apiBaseUrl}/events`);
    source.addEventListener('open', onOpen);
    source.addEventListener('schedule_changed', (event) => subscriber.next(event.data));
    source.addEventListener('error', () => {
      onError();
      if (source.readyState === EventSource.CLOSED) {
        subscriber.error(new Error('The schedule event stream closed.'));
      }
    });
    return () => source.close();
  });
}

@Injectable({ providedIn: 'root' })
export class ScheduleEventsGateway {
  private readonly opened = signal(0);
  private readonly lost = signal(false);
  readonly connections = this.opened.asReadonly();
  readonly stopped = this.lost.asReadonly();
  readonly version = toSignal(
    scheduleVersions(
      () => {
        this.opened.update((count) => count + 1);
        this.lost.set(false);
      },
      () => this.lost.set(true),
    ).pipe(
      retry({ delay: reconnectDelayMs }),
      throttleTime(readIntervalMs, asyncScheduler, { leading: true, trailing: true }),
    ),
  );
}

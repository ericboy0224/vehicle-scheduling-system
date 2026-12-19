import { linkedSignal, signal, untracked } from '@angular/core';
import { type ScheduleEventsGateway } from '../gateways/schedule-events-gateway';

export function reloadOnReconnect(events: ScheduleEventsGateway) {
  const failed = signal(false);
  const key = linkedSignal<number, number>({
    source: events.connections,
    computation: (count, previous) =>
      previous !== undefined && !untracked(failed) ? previous.value : count,
  });
  async function watch<T>(load: Promise<T>): Promise<T> {
    try {
      const value = await load;
      failed.set(false);
      return value;
    } catch (error) {
      failed.set(true);
      throw error;
    }
  }
  return { key: key.asReadonly(), watch };
}

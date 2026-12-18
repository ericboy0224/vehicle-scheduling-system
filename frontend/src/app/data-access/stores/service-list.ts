import { linkedSignal, resource, signal } from '@angular/core';
import { type ScheduleEventsGateway } from '../gateways/schedule-events-gateway';
import { type Service, type ServicesGateway } from '../gateways/services-gateway';

interface ReadState {
  event: string | undefined;
  shown: string | null;
  reading: boolean;
}

export function serviceListResource(gateway: ServicesGateway, events: ScheduleEventsGateway) {
  const shownVersion = signal<string | null>(null);
  const reading = signal(false);
  const readVersion = linkedSignal<ReadState, string | null>({
    source: () => ({ event: events.version(), shown: shownVersion(), reading: reading() }),
    computation: ({ event, shown, reading }, previous) =>
      event === undefined || reading || event === shown ? (previous?.value ?? null) : event,
  });
  const services = resource({
    params: () => ({ version: readVersion() }),
    loader: async ({ abortSignal }) => {
      reading.set(true);
      try {
        const { services, version } = await gateway.list();
        if (!abortSignal.aborted) {
          shownVersion.set(version);
        }
        return services;
      } finally {
        if (!abortSignal.aborted) {
          reading.set(false);
        }
      }
    },
  });
  const shown = linkedSignal<Service[] | undefined, Service[] | undefined>({
    source: () => (services.hasValue() ? services.value() : undefined),
    computation: (list, previous) => list ?? previous?.value,
  });
  return Object.assign(services, {
    version: shownVersion.asReadonly(),
    shown: shown.asReadonly(),
  });
}

import { computed, linkedSignal, resource, type Signal } from '@angular/core';
import { type ConflictsGateway, type VersionedConflicts } from '../gateways/conflicts-gateway';
import { type Service } from '../gateways/services-gateway';

export function conflictListResource(
  gateway: ConflictsGateway,
  services: Signal<Service[] | undefined>,
  servicesVersion: Signal<string | null>,
) {
  const conflicts = resource({
    params: () => services(),
    loader: () => gateway.list(),
  });
  const shown = linkedSignal<VersionedConflicts | null | undefined, VersionedConflicts | null>({
    source: () => (conflicts.error() ? null : conflicts.hasValue() ? conflicts.value() : undefined),
    computation: (next, previous) => (next === undefined ? (previous?.value ?? null) : next),
  });
  return Object.assign(conflicts, {
    list: computed(() => shown()?.conflicts ?? []),
    current: computed(() => {
      const value = shown();
      return value?.version === servicesVersion() ? value.conflicts : [];
    }),
  });
}

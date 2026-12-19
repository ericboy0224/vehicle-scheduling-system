import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ConflictsGateway } from '../../data-access/gateways/conflicts-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { ServicesGateway } from '../../data-access/gateways/services-gateway';
import {
  eight,
  FakeConflictsGateway,
  FakeServicesGateway,
  lowBattery,
  occupancy,
  services,
  timed,
} from './schedule-viewer-fixtures';
import { ScheduleViewerStore } from './schedule-viewer-store';

describe('ScheduleViewerStore', () => {
  let store: ScheduleViewerStore;
  let gateway: FakeServicesGateway;
  let conflicts: FakeConflictsGateway;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;

  async function wait(ms = 0) {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  }

  async function answer(list = services) {
    gateway.reads.at(-1)?.resolve(list);
    await wait();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 8, 12, 0));
    gateway = new FakeServicesGateway();
    conflicts = new FakeConflictsGateway();
    version = signal<string | undefined>(undefined);
    connections = signal(0);
    TestBed.configureTestingModule({
      providers: [
        ScheduleViewerStore,
        { provide: ServicesGateway, useValue: gateway },
        { provide: ConflictsGateway, useValue: conflicts },
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
      ],
    });
    store = TestBed.inject(ScheduleViewerStore);
    await wait();
  });

  afterEach(() => vi.useRealTimers());

  it('should give the schedule span and the count of vehicles', async () => {
    await answer();
    expect(store.scheduleSpan()).toBe('08:00:00 – 08:23:30');
    expect(store.vehicleCount()).toBe(2);
  });

  it('should list the stops of each station by arrival time', async () => {
    await answer();
    expect(
      store
        .stationGroups()
        .map((group) => [
          group.stationId,
          group.stops.map((stop) => `${stop.platformId} ${stop.service.service_id}`),
        ]),
    ).toEqual([
      ['S1', ['P1A 101', 'P1B 201', 'P1A 102', 'P1A 103']],
      ['S2', ['P2A 101', 'P2A 201', 'P2B 102', 'P2A 103']],
      ['S3', ['P3A 101', 'P3A 102', 'P3B 201']],
    ]);
  });

  it('should open several services at the same time', async () => {
    await answer();
    store.toggle(101);
    store.toggle(201);
    store.toggle(101);
    store.toggle(103);
    expect([...store.openServiceIds()]).toEqual([201, 103]);
  });

  it('should read again on a new version and keep the old data during the read', async () => {
    await answer();
    expect([gateway.reads.length, store.serviceList().length]).toEqual([1, 4]);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    expect(gateway.reads).toHaveLength(2);
    expect(store.serviceList()).toHaveLength(4);
    await answer([timed(301, 'V3', eight, ['Y', 'B1', 'P1A'])]);
    expect(store.serviceList().map((service) => service.service_id)).toEqual([301]);
  });

  it('should not read for the first event when it has the version on the screen', async () => {
    await answer();
    version.set('a-0');
    await wait();
    expect(gateway.reads).toHaveLength(1);
    version.set('a-1');
    await wait();
    expect(gateway.reads).toHaveLength(2);
  });

  it('should wait for a read before it compares a new version', async () => {
    version.set('a-0');
    await wait();
    await answer();
    expect(gateway.reads).toHaveLength(1);
  });

  it('should keep the old data when a read fails', async () => {
    await answer();
    expect(store.serviceList()).toHaveLength(4);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    gateway.reads[1].reject(new Error('down'));
    await wait();
    expect(store.services.error()?.message).toBe('down');
    expect(store.serviceList()).toHaveLength(4);
    store.reload();
    await wait();
    expect(gateway.reads).toHaveLength(3);
    await answer();
    expect(store.services.error()).toBeUndefined();
  });

  it('should read the conflicts after each read of the services', async () => {
    expect(conflicts.reads).toHaveLength(0);
    await answer();
    expect(conflicts.reads).toHaveLength(1);
    conflicts.reads[0].resolve([occupancy, lowBattery]);
    await wait();
    expect(store.conflictList()).toEqual([occupancy, lowBattery]);
    expect(store.currentConflicts()).toEqual([occupancy, lowBattery]);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    expect(conflicts.reads).toHaveLength(1);
    await answer([...services]);
    expect(conflicts.reads).toHaveLength(2);
    expect(store.conflictList()).toEqual([occupancy, lowBattery]);
    conflicts.reads[1].resolve([]);
    await wait();
    expect(store.conflictList()).toEqual([]);
    expect(store.currentConflicts()).toEqual([]);
  });

  it('should mark the bars only when the conflicts have the version of the services', async () => {
    await answer();
    conflicts.reads[0].resolve([occupancy]);
    await wait();
    expect(store.currentConflicts()).toEqual([occupancy]);
    gateway.version = 'a-1';
    conflicts.version = 'a-2';
    version.set('a-1');
    await wait();
    await answer([...services]);
    expect(store.conflictList()).toEqual([occupancy]);
    expect(store.currentConflicts()).toEqual([]);
    conflicts.reads[1].resolve([lowBattery]);
    await wait();
    expect(store.conflictList()).toEqual([lowBattery]);
    expect(store.currentConflicts()).toEqual([]);
    gateway.version = 'a-2';
    version.set('a-2');
    await wait();
    await answer([...services]);
    conflicts.reads[2].resolve([lowBattery]);
    await wait();
    expect(store.currentConflicts()).toEqual([lowBattery]);
  });

  it('should not read the conflicts again for an event with the version on the screen', async () => {
    await answer();
    version.set('a-0');
    await wait();
    expect(conflicts.reads).toHaveLength(1);
  });
});

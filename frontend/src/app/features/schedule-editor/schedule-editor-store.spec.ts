import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, type Subscriber } from 'rxjs';
import { type Block, BlocksGateway } from '../../data-access/gateways/blocks-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { ConflictsGateway } from '../../data-access/gateways/conflicts-gateway';
import {
  type Conflict,
  type Service,
  type ServiceChange,
  type ServiceImpact,
  type ServiceInput,
  ServicesGateway,
  type TimedService,
} from '../../data-access/gateways/services-gateway';
import { secondsOfDay, timeOfDay } from '../../domain/time-of-day';
import { dryRunDelayMs, ScheduleEditorStore } from './schedule-editor-store';

interface DryRunCall {
  change: ServiceChange;
  subscriber: Subscriber<ServiceImpact>;
  answered: boolean;
  cancelled: boolean;
}

function timed(serviceId: number, vehicleId: string, startS: number, nodeIds: string[]): Service {
  return {
    service_id: serviceId,
    vehicle_id: vehicleId,
    start_s: startS,
    end_s: startS + 30 * (nodeIds.length - 1),
    path: nodeIds.map((nodeId, index) => ({
      node_id: nodeId,
      stop_time_s: nodeId.startsWith('P') ? 60 : null,
      arrival_s: startS + 30 * index,
      departure_s: startS + 30 * index + (nodeId.startsWith('B') ? 30 : 0),
    })),
  };
}

const overlap: Conflict = {
  kind: 'overlap',
  message: 'Service 101 and service 102 of V1 overlap from 08:05:00 to 08:05:30.',
  service_ids: [101, 102],
  vehicle_ids: ['V1'],
  node_ids: [],
  start_s: 29100,
  end_s: 29130,
  block_ids: [],
  level: 'error',
};
const conflictError = {
  code: 'new_conflict',
  message: 'The change adds a new conflict.',
  field_errors: [],
};

class FakeServicesGateway {
  services: Service[] = [
    timed(201, 'V2', 28980, ['Y', 'B2', 'P1B']),
    timed(103, 'V1', 30000, ['Y', 'B1', 'P1A']),
    timed(101, 'V1', 28800, ['Y', 'B1', 'P1A']),
    timed(110, 'V10', 28800, ['Y', 'B1', 'P1A']),
  ];
  failure: unknown = null;
  readonly dryRunCalls: DryRunCall[] = [];
  readonly createCalls: ServiceInput[] = [];
  readonly updateCalls: [number, ServiceInput][] = [];
  readonly deleteCalls: number[] = [];
  version = 'a-0';
  listCount = 0;
  holdWrites = false;
  release: (() => void) | null = null;

  holdReads = false;
  releaseRead: (() => void) | null = null;

  list(): Promise<{ services: Service[]; version: string }> {
    this.listCount += 1;
    const version = this.version;
    if (!this.holdReads) {
      return Promise.resolve({ services: this.services, version });
    }
    return new Promise((resolve) => {
      this.releaseRead = () => resolve({ services: this.services, version });
    });
  }

  dryRun(change: ServiceChange): Observable<ServiceImpact> {
    return new Observable((subscriber) => {
      const call: DryRunCall = { change, subscriber, answered: false, cancelled: false };
      this.dryRunCalls.push(call);
      return () => {
        call.cancelled = !call.answered;
      };
    });
  }

  create(service: ServiceInput): Promise<Service> {
    this.createCalls.push(service);
    return this.write({ ...timed(301, service.vehicle_id, service.start_s, ['Y', 'B1']) });
  }

  update(serviceId: number, service: ServiceInput): Promise<Service> {
    this.updateCalls.push([serviceId, service]);
    return this.write(timed(serviceId, service.vehicle_id, service.start_s, ['Y', 'B1']));
  }

  delete(serviceId: number): Promise<void> {
    this.deleteCalls.push(serviceId);
    return this.write(undefined);
  }

  answer(conflicts: Conflict[], service: TimedService | null = null): void {
    const call = this.dryRunCalls.at(-1);
    if (call) {
      call.answered = true;
    }
    call?.subscriber.next({ service, conflicts });
    call?.subscriber.complete();
  }

  private write<T>(result: T): Promise<T> {
    return new Promise((resolve, reject) => {
      const settle = () => {
        if (this.failure !== null) {
          reject(this.failure);
          return;
        }
        this.version = `a-${Number(this.version.slice(2)) + 1}`;
        resolve(result);
      };
      if (this.holdWrites) {
        this.release = settle;
      } else {
        settle();
      }
    });
  }
}

class FakeBlocksGateway {
  list(): Promise<Block[]> {
    return Promise.resolve([
      { block_id: 'B1', traversal_time_s: 30 },
      { block_id: 'B2', traversal_time_s: 45 },
    ]);
  }
}

describe('ScheduleEditorStore', () => {
  let gateway: FakeServicesGateway;
  let store: ScheduleEditorStore;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;

  async function wait(ms = 0): Promise<void> {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  }

  function fillNewService(): void {
    store.openNew();
    store.startTime.set(timeOfDay(28800));
    store.addNode('Y');
    store.addNode('B1');
    store.addNode('P1A');
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    gateway = new FakeServicesGateway();
    version = signal<string | undefined>(undefined);
    connections = signal(0);
    TestBed.configureTestingModule({
      providers: [
        ScheduleEditorStore,
        { provide: ServicesGateway, useValue: gateway },
        { provide: BlocksGateway, useValue: new FakeBlocksGateway() },
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
        {
          provide: ConflictsGateway,
          useValue: { list: () => Promise.resolve({ conflicts: [], version: null }) },
        },
      ],
    });
    store = TestBed.inject(ScheduleEditorStore);
    await wait();
  });

  afterEach(() => vi.useRealTimers());

  it('should group the services by vehicle and sort them by start time', () => {
    expect(
      store
        .vehicleGroups()
        .map((group) => [group.vehicleId, group.services.map((service) => service.service_id)]),
    ).toEqual([
      ['V1', [101, 103]],
      ['V2', [201]],
      ['V10', [110]],
    ]);
  });

  it('should offer the next free vehicle number for a new service', () => {
    store.openNew();
    expect(store.vehicleText()).toBe('11');
    expect(store.vehicleIds()).toEqual(['V1', 'V2', 'V10']);
  });

  it('should offer the next free vehicle once the list loads and keep a typed number', async () => {
    gateway.holdReads = true;
    const early = TestBed.runInInjectionContext(() => new ScheduleEditorStore());
    early.openNew();
    await wait();
    expect([early.vehicleText(), early.hasChange()]).toEqual(['', false]);
    gateway.holdReads = false;
    gateway.releaseRead?.();
    await wait();
    expect([early.vehicleText(), early.hasChange()]).toEqual(['11', false]);
    early.vehicleText.set('4');
    gateway.services = [...gateway.services, timed(111, 'V11', 28800, ['Y', 'B1', 'P1A'])];
    version.set('a-1');
    await wait();
    expect([early.nextVehicleNumber(), early.vehicleText(), early.hasChange()]).toEqual([
      12,
      '4',
      true,
    ]);
  });

  it('should offer only the valid next nodes', () => {
    store.openNew();
    expect(store.nextNodeIds()).toHaveLength(7);
    store.addNode('Y');
    expect(store.nextNodeIds()).toEqual(['B1', 'B2']);
    store.addNode('B1');
    store.removeLastNode();
    expect(store.pathNodeIds()).toEqual(['Y']);
  });

  it('should not add a node that is not a valid next node', () => {
    store.openNew();
    store.addNode('Y');
    store.addNode('P2A');
    expect(store.pathNodeIds()).toEqual(['Y']);
  });

  it('should undo one path step and reset to the saved path', () => {
    const saved = gateway.services[0];
    store.openEdit(saved);
    expect([store.canRemoveLastNode(), store.canUndo(), store.canReset()]).toEqual([
      true,
      false,
      false,
    ]);
    store.removeLastNode();
    store.removeLastNode();
    store.undo();
    expect(store.pathNodeIds()).toEqual(saved.path.slice(0, -1).map((node) => node.node_id));
    store.addNode(saved.path.at(-1)?.node_id ?? '');
    store.addNode('B4');
    expect(store.canReset()).toBe(true);
    store.reset();
    expect(store.pathNodeIds()).toEqual(saved.path.map((node) => node.node_id));
    expect(store.canReset()).toBe(false);
    store.undo();
    expect(store.pathNodeIds().at(-1)).toBe('B4');
  });

  it('should start a new path history each time the drawer opens', () => {
    store.openEdit(gateway.services[0]);
    store.removeLastNode();
    store.closeDrawer();
    expect(store.path()).toEqual([]);
    store.openNew();
    expect([store.canRemoveLastNode(), store.canUndo(), store.canReset()]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('should give a new platform the default stop time', () => {
    fillNewService();
    expect(store.path()).toEqual([
      { nodeId: 'Y', stopTimeS: null },
      { nodeId: 'B1', stopTimeS: null },
      { nodeId: 'P1A', stopTimeS: 60 },
    ]);
  });

  it('should send nothing while the form is not valid', async () => {
    store.openNew();
    store.startTime.set(timeOfDay(28800));
    store.addNode('Y');
    await wait(1000);
    store.addNode('B1');
    store.addNode('P1A');
    for (const stopTimeS of [4000, null, 60.5]) {
      store.setStopTime(2, stopTimeS);
      await wait(1000);
    }
    store.setStopTime(2, 60);
    for (const vehicleText of ['X', '0', '007', '1234567890', '']) {
      store.vehicleText.set(vehicleText);
      expect(store.vehicleId()).toBeNull();
      await wait(1000);
    }
    store.vehicleText.set('999999999');
    expect(store.vehicleId()).toBe('V999999999');
    store.startTime.set(new Date(Number.NaN));
    await wait(1000);
    expect(gateway.dryRunCalls).toEqual([]);
  });

  it('should send a dry run 0.4 seconds after the last change', async () => {
    fillNewService();
    await wait(dryRunDelayMs - 100);
    store.setStopTime(2, 90);
    await wait(dryRunDelayMs - 1);
    expect(gateway.dryRunCalls).toHaveLength(0);
    await wait(1);
    expect(gateway.dryRunCalls.map((call) => call.change)).toEqual([
      {
        replaces: null,
        service: {
          vehicle_id: 'V11',
          start_s: 28800,
          path: [{ node_id: 'Y' }, { node_id: 'B1' }, { node_id: 'P1A', stop_time_s: 90 }],
        },
      },
    ]);
  });

  it('should cancel an older dry run when a new change comes', async () => {
    fillNewService();
    await wait(dryRunDelayMs);
    const older = gateway.dryRunCalls[0];
    store.setStopTime(2, 90);
    await wait(dryRunDelayMs);
    expect(older.cancelled).toBe(true);
    expect(gateway.dryRunCalls).toHaveLength(2);
  });

  it('should show the computed times and allow a save without new conflicts', async () => {
    fillNewService();
    expect(store.canSave()).toBe(false);
    await wait(dryRunDelayMs);
    const service = { ...timed(0, 'V11', 28800, ['Y', 'B1', 'P1A']), service_id: null };
    gateway.answer([], service);
    await wait();
    expect(store.pathRows().map((row) => [row.kind, row.timed?.arrival_s, row.changed])).toEqual([
      ['yard', 28800, false],
      ['block', 28830, false],
      ['platform', 28860, false],
    ]);
    expect(store.pathRows()[1].traversalTimeS).toBe(30);
    expect(store.canSave()).toBe(true);
  });

  it('should block a save when the dry run finds a new conflict', async () => {
    fillNewService();
    await wait(dryRunDelayMs);
    gateway.answer([overlap]);
    await wait();
    expect(store.impact()?.conflicts).toEqual([overlap]);
    expect(store.canSave()).toBe(false);
    await store.save();
    expect(gateway.createCalls).toEqual([]);
  });

  it('should create a service, close the drawer, and read the list again', async () => {
    fillNewService();
    await wait(dryRunDelayMs);
    gateway.answer([]);
    await wait();
    const listCount = gateway.listCount;
    await store.save();
    await wait();
    expect(gateway.createCalls).toHaveLength(1);
    expect(store.drawer()).toBeNull();
    expect(gateway.listCount).toBe(listCount + 1);
  });

  it('should read the list once on page load and once for the event of its version', async () => {
    expect(gateway.listCount).toBe(1);
    version.set('a-0');
    await wait();
    expect(gateway.listCount).toBe(1);
    version.set('a-1');
    await wait();
    expect(gateway.listCount).toBe(2);
  });

  it('should not read again for the event of its own write', async () => {
    version.set('a-0');
    fillNewService();
    await wait(dryRunDelayMs);
    gateway.answer([]);
    await wait();
    gateway.holdWrites = true;
    const saved = store.save();
    await wait();
    gateway.release?.();
    version.set('a-1');
    await saved;
    await wait();
    expect(gateway.listCount).toBe(2);
    expect(store.serviceList().map((service) => service.service_id)).toContain(201);
  });

  it('should read again when a write commits between the version and the services', async () => {
    version.set('a-0');
    await wait();
    gateway.holdReads = true;
    store.reload();
    await wait();
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    expect(gateway.listCount).toBe(2);
    gateway.holdReads = false;
    gateway.releaseRead?.();
    await wait();
    expect(gateway.listCount).toBe(3);
    await wait();
    expect(gateway.listCount).toBe(3);
  });

  it('should keep the drawer and block Save when another user deleted its service', async () => {
    store.openEdit(gateway.services[1]);
    store.setStopTime(2, 90);
    await wait(dryRunDelayMs);
    gateway.answer([]);
    await wait();
    expect([store.canSave(), store.missingServiceError()]).toEqual([true, null]);
    gateway.services = gateway.services.filter((service) => service.service_id !== 103);
    gateway.version = 'a-1';
    version.set('a-1');
    await wait();
    expect(store.drawer()?.replaces?.service_id).toBe(103);
    expect(store.path()[2].stopTimeS).toBe(90);
    expect(store.missingServiceError()?.message).toBe(
      'Another user deleted service 103. You cannot save it.',
    );
    expect(store.canSave()).toBe(false);
  });

  it('should block Save after an edit until the new dry run answers', async () => {
    fillNewService();
    await wait(dryRunDelayMs);
    gateway.answer([]);
    await wait();
    expect(store.canSave()).toBe(true);
    store.setStopTime(2, 90);
    expect(store.canSave()).toBe(false);
    await wait(dryRunDelayMs);
    expect(gateway.dryRunCalls).toHaveLength(2);
    expect(store.canSave()).toBe(false);
    gateway.answer([]);
    await wait();
    expect(store.canSave()).toBe(true);
  });

  it('should show the error response of a 409 and check again', async () => {
    fillNewService();
    await wait(dryRunDelayMs);
    gateway.answer([]);
    await wait();
    gateway.failure = conflictError;
    const listCount = gateway.listCount;
    await store.save();
    await wait();
    expect(store.saveState()).toEqual({ state: 'failed', error: conflictError });
    expect(store.drawer()).not.toBeNull();
    expect(gateway.listCount).toBe(listCount + 1);
    expect(store.canSave()).toBe(false);
    await wait(dryRunDelayMs);
    expect(gateway.dryRunCalls).toHaveLength(2);
    expect(store.canSave()).toBe(false);
    gateway.answer([]);
    await wait();
    expect(store.canSave()).toBe(true);
  });

  it('should keep the drawer while a save runs and show its failure', async () => {
    fillNewService();
    await wait(dryRunDelayMs);
    gateway.answer([]);
    await wait();
    const drawer = store.drawer();
    gateway.holdWrites = true;
    gateway.failure = conflictError;
    const saving = store.save();
    expect(store.saving()).toBe(true);
    store.openEdit(gateway.services[2]);
    store.openNew();
    store.closeDrawer();
    expect(store.drawer()).toBe(drawer);
    gateway.release?.();
    await saving;
    expect(store.saving()).toBe(false);
    expect(store.drawer()).toBe(drawer);
    expect(store.saveState()).toEqual({ state: 'failed', error: conflictError });
  });

  it('should fill the drawer from a saved service and update it', async () => {
    const saved = gateway.services[2];
    store.openEdit(saved);
    expect(store.vehicleText()).toBe('1');
    expect(secondsOfDay(store.startTime())).toBe(28800);
    await wait(dryRunDelayMs);
    expect(gateway.dryRunCalls[0].change.replaces).toBe(101);
    gateway.answer([], { ...saved, start_s: 28800 });
    await wait();
    await store.save();
    expect(gateway.updateCalls.map(([serviceId]) => serviceId)).toEqual([101]);
  });

  it('should mark the computed times that differ from the saved service', async () => {
    const saved = gateway.services[2];
    store.openEdit(saved);
    store.startTime.set(timeOfDay(28860));
    await wait(dryRunDelayMs);
    gateway.answer([], timed(101, 'V1', 28860, ['Y', 'B1', 'P1A']));
    await wait();
    expect(store.pathRows().every((row) => row.changed)).toBe(true);
  });

  it('should run a dry run before a delete and block a delete with a new conflict', async () => {
    store.openDelete(gateway.services[2]);
    await wait();
    expect(gateway.dryRunCalls[0].change).toEqual({ replaces: 101 });
    gateway.answer([{ ...overlap, kind: 'continuity' }]);
    await wait();
    expect(store.canDelete()).toBe(false);
    expect(await store.confirmDelete()).toBe(false);
    expect(gateway.deleteCalls).toEqual([]);
  });

  it('should delete a service without a new conflict', async () => {
    store.openDelete(gateway.services[2]);
    await wait();
    gateway.answer([]);
    await wait();
    expect(await store.confirmDelete()).toBe(true);
    expect(gateway.deleteCalls).toEqual([101]);
    expect(store.deleteTarget()).toBeNull();
  });

  it('should close the drawer when its service is deleted', async () => {
    store.openEdit(gateway.services[2]);
    store.openDelete(gateway.services[2]);
    await wait();
    gateway.answer([]);
    await wait();
    expect(await store.confirmDelete()).toBe(true);
    expect(store.drawer()).toBeNull();
  });

  it('should show the error response when the backend rejects a delete', async () => {
    store.openDelete(gateway.services[2]);
    await wait();
    gateway.answer([]);
    await wait();
    gateway.failure = conflictError;
    const listCount = gateway.listCount;
    gateway.holdWrites = true;
    const deleting = store.confirmDelete();
    expect(store.deleting()).toBe(true);
    expect(store.canDelete()).toBe(false);
    gateway.release?.();
    expect(await deleting).toBe(false);
    await wait();
    expect(store.deleteState()).toEqual({ state: 'failed', error: conflictError });
    expect(gateway.listCount).toBe(listCount + 1);
  });
});

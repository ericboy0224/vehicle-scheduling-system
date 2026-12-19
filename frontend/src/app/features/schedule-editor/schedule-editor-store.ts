import {
  computed,
  inject,
  Injectable,
  linkedSignal,
  resource,
  type Signal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { switchMap, timer } from 'rxjs';
import { BlocksGateway } from '../../data-access/gateways/blocks-gateway';
import { ConflictsGateway } from '../../data-access/gateways/conflicts-gateway';
import { conflictListResource } from '../../data-access/stores/conflict-list';
import { reloadOnReconnect } from '../../data-access/stores/reload-on-reconnect';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { serviceListResource } from '../../data-access/stores/service-list';
import { type ErrorResponse, toErrorResponse } from '../../data-access/gateways/error-response';
import {
  maxStartS,
  maxStopTimeS,
  minStopTimeS,
  type Service,
  type ServiceChange,
  type ServiceInput,
  ServicesGateway,
  type TimedPathNode,
  vehicleIdPattern,
} from '../../data-access/gateways/services-gateway';
import * as pathHistory from '../../domain/path-history';
import {
  isFilterActive,
  isSameFilter,
  matchesService,
  noFilter,
  type ServiceFilter,
} from '../../domain/filter';
import { secondsOfDay, timeOfDay } from '../../domain/time-of-day';
import { groupByVehicle, vehicleNumber } from '../../domain/vehicle';
import { plural } from '../../shared/plural';
import { hasBlockingConflict, levelByKey } from '../../shared/conflict-list/conflict-list';
import {
  isBlock,
  isPlatform,
  type NodeId,
  type NodeKind,
  nextNodeIds,
  nodeKind,
} from '../../domain/track-graph';

export { maxStartS, maxStopTimeS, minStopTimeS };
export type { Conflict, Service } from '../../data-access/gateways/services-gateway';

export const dryRunDelayMs = 400;
export const defaultStopTimeS = 60;

export interface PathRow extends pathHistory.PathNode {
  kind: NodeKind;
  validStopTime: boolean;
  traversalTimeS: number | null;
  timed: TimedPathNode | null;
  changed: boolean;
}

export interface VehicleGroup {
  vehicleId: string;
  services: Service[];
}

export interface FilteredGroup extends VehicleGroup {
  total: number;
}

export interface Drawer {
  replaces: Service | null;
  vehicleText: string | null;
  startS: number | null;
}

export type WriteState = { state: 'writing' } | { state: 'failed'; error: ErrorResponse } | null;

function isStopTime(value: number | null): value is number {
  return (
    value !== null && Number.isInteger(value) && value >= minStopTimeS && value <= maxStopTimeS
  );
}

function errorResponseOf(error: Error | undefined): ErrorResponse | null {
  return error ? toErrorResponse(error.cause ?? error) : null;
}

@Injectable()
export class ScheduleEditorStore {
  private readonly gateway = inject(ServicesGateway);
  private readonly blocksGateway = inject(BlocksGateway);
  private readonly events = inject(ScheduleEventsGateway);
  private readonly conflictsGateway = inject(ConflictsGateway);

  readonly services = serviceListResource(this.gateway, this.events);
  readonly conflicts = conflictListResource(
    this.conflictsGateway,
    this.services.shown,
    this.services.version,
  );
  readonly serviceLevels = computed(() =>
    levelByKey(this.conflicts.current(), (conflict) => conflict.service_ids),
  );
  private readonly reconnect = reloadOnReconnect(this.events);
  readonly blocks = resource({
    params: () => this.reconnect.key(),
    loader: () => this.reconnect.watch(this.blocksGateway.list()),
  });

  readonly shownServices = this.services.shown;
  readonly serviceList = computed(() => this.shownServices() ?? []);
  readonly vehicleGroups = computed<VehicleGroup[]>(() => {
    return groupByVehicle(this.serviceList()).map(([vehicleId, services]) => ({
      vehicleId,
      services: services.sort((a, b) => a.start_s - b.start_s || a.service_id - b.service_id),
    }));
  });
  readonly vehicleIds = computed(() => this.vehicleGroups().map((group) => group.vehicleId));

  private readonly filterSource = signal<Signal<ServiceFilter>>(signal(noFilter));
  private readonly wantedFilter = linkedSignal<ServiceFilter, ServiceFilter>({
    source: () => this.filterSource()(),
    computation: (next, previous) =>
      previous && isSameFilter(previous.value, next) ? previous.value : next,
  });
  readonly filter = computed<ServiceFilter>(() => {
    const filter = this.wantedFilter();
    if (this.shownServices() === undefined) {
      return filter;
    }
    const known = new Set(this.vehicleIds());
    const vehicleIds = filter.vehicleIds.filter((vehicleId) => known.has(vehicleId));
    return vehicleIds.length === filter.vehicleIds.length ? filter : { ...filter, vehicleIds };
  });
  readonly filterActive = computed(() => isFilterActive(this.filter()));
  readonly filteredGroups = computed<FilteredGroup[]>(() =>
    this.vehicleGroups()
      .map(({ vehicleId, services }) => ({
        vehicleId,
        services: services.filter((service) => matchesService(service, this.filter())),
        total: services.length,
      }))
      .filter((group) => group.services.length > 0),
  );
  readonly filteredCount = computed(() =>
    this.filteredGroups().reduce((count, group) => count + group.services.length, 0),
  );
  private readonly savedServiceId = signal<number | null>(null);
  readonly savedNotice = computed(() => {
    const savedService = this.serviceList().find(
      (service) => service.service_id === this.savedServiceId(),
    );
    return savedService
      ? {
          serviceId: savedService.service_id,
          hidden: !matchesService(savedService, this.filter()),
        }
      : null;
  });
  readonly nextVehicleNumber = computed(
    () => Math.max(0, ...this.vehicleIds().map(vehicleNumber)) + 1,
  );
  readonly traversalTimes = computed(
    () =>
      new Map(
        (this.blocks.hasValue() ? this.blocks.value() : []).map((block) => [
          block.block_id,
          block.traversal_time_s,
        ]),
      ),
  );

  readonly drawer = signal<Drawer | null>(null);
  readonly defaultVehicleText = computed(() =>
    this.shownServices() === undefined ? '' : String(this.nextVehicleNumber()),
  );
  readonly vehicleText = linkedSignal<{ drawer: Drawer | null; fallback: string }, string>({
    source: () => ({ drawer: this.drawer(), fallback: this.defaultVehicleText() }),
    computation: (next, previous) => {
      const start = next.drawer?.vehicleText ?? next.fallback;
      if (previous === undefined || previous.source.drawer !== next.drawer) {
        return start;
      }
      const before = previous.source.drawer?.vehicleText ?? previous.source.fallback;
      return previous.value === before ? start : previous.value;
    },
  });
  readonly startTime = signal<Date | null>(null);
  private readonly history = signal(pathHistory.startPathHistory([]));
  readonly pathAnnouncement = signal('');
  readonly path = computed(() => pathHistory.currentPath(this.history()));
  readonly pathNodeIds = computed(() => this.path().map((node) => node.nodeId));
  readonly canRemoveLastNode = computed(() => pathHistory.canRemoveLastNode(this.history()));
  readonly canUndo = computed(() => pathHistory.canUndo(this.history()));
  readonly canReset = computed(() => pathHistory.canReset(this.history()));
  readonly hasChange = computed(() => {
    const drawer = this.drawer();
    const startTime = this.startTime();
    return (
      drawer !== null &&
      (this.canReset() ||
        this.vehicleText() !== (drawer.vehicleText ?? this.defaultVehicleText()) ||
        (startTime === null ? drawer.startS !== null : secondsOfDay(startTime) !== drawer.startS))
    );
  });

  readonly startS = computed(() => {
    const seconds = secondsOfDay(this.startTime());
    return seconds !== null && seconds <= maxStartS ? seconds : null;
  });
  readonly vehicleId = computed(() => {
    const vehicleId = `V${this.vehicleText().trim()}`;
    return vehicleIdPattern.test(vehicleId) ? vehicleId : null;
  });
  readonly nextNodeIds = computed<readonly NodeId[]>(() => nextNodeIds(this.pathNodeIds()));
  readonly serviceInput = computed<ServiceInput | null>(() => {
    const vehicleId = this.vehicleId();
    const startS = this.startS();
    const path = this.path();
    const stopTimesValid = path.every(
      (pathNode) => !isPlatform(pathNode.nodeId) || isStopTime(pathNode.stopTimeS),
    );
    if (vehicleId === null || startS === null || path.length < 2 || !stopTimesValid) {
      return null;
    }
    return {
      vehicle_id: vehicleId,
      start_s: startS,
      path: path.map((pathNode) =>
        isPlatform(pathNode.nodeId)
          ? { node_id: pathNode.nodeId, stop_time_s: pathNode.stopTimeS }
          : { node_id: pathNode.nodeId },
      ),
    };
  });
  readonly serviceChange = computed<ServiceChange | undefined>(() => {
    const drawer = this.drawer();
    const service = this.serviceInput();
    if (drawer === null || service === null) {
      return undefined;
    }
    return { replaces: drawer.replaces?.service_id ?? null, service };
  });

  readonly dryRun = rxResource({
    params: () => this.serviceChange(),
    stream: ({ params }) => timer(dryRunDelayMs).pipe(switchMap(() => this.gateway.dryRun(params))),
  });
  readonly impact = computed(() =>
    this.dryRun.status() === 'resolved' && this.dryRun.hasValue() ? this.dryRun.value() : null,
  );
  readonly dryRunError = computed(() => errorResponseOf(this.dryRun.error()));
  readonly saveState = linkedSignal<ServiceChange | undefined, WriteState>({
    source: this.serviceChange,
    computation: () => null,
  });
  readonly saving = computed(() => this.saveState()?.state === 'writing');
  readonly missingServiceError = computed<ErrorResponse | null>(() => {
    const replaces = this.drawer()?.replaces;
    const services = this.shownServices();
    if (
      !replaces ||
      !services ||
      services.some((service) => service.service_id === replaces.service_id)
    ) {
      return null;
    }
    return {
      code: 'service_deleted',
      message: `Another user deleted service ${replaces.service_id}. You cannot save it.`,
      field_errors: [],
    };
  });
  readonly canSave = computed(
    () =>
      this.serviceChange() !== undefined &&
      this.impact() != null &&
      !hasBlockingConflict(this.impact()?.conflicts ?? []) &&
      !this.saving() &&
      this.missingServiceError() === null,
  );

  readonly pathRows = computed<PathRow[]>(() => {
    const timedPath = this.impact()?.service?.path ?? [];
    const savedPath = this.drawer()?.replaces?.path ?? null;
    const traversalTimes = this.traversalTimes();
    return this.path().map((pathNode, index) => {
      const timed = timedPath[index] ?? null;
      const saved = savedPath?.[index];
      return {
        ...pathNode,
        kind: nodeKind(pathNode.nodeId),
        validStopTime: !isPlatform(pathNode.nodeId) || isStopTime(pathNode.stopTimeS),
        traversalTimeS: isBlock(pathNode.nodeId)
          ? (traversalTimes.get(pathNode.nodeId) ?? null)
          : null,
        timed,
        changed:
          savedPath !== null &&
          timed !== null &&
          (saved?.node_id !== timed.node_id ||
            saved.arrival_s !== timed.arrival_s ||
            saved.departure_s !== timed.departure_s),
      };
    });
  });

  readonly deleteTarget = signal<Service | null>(null);
  readonly deleteDryRun = rxResource({
    params: () => {
      const target = this.deleteTarget();
      return target ? { replaces: target.service_id } : undefined;
    },
    stream: ({ params }) => this.gateway.dryRun(params),
  });
  readonly deleteImpact = computed(() =>
    this.deleteDryRun.status() === 'resolved' && this.deleteDryRun.hasValue()
      ? this.deleteDryRun.value()
      : null,
  );
  readonly deleteDryRunError = computed(() => errorResponseOf(this.deleteDryRun.error()));
  readonly deleteState = linkedSignal<Service | null, WriteState>({
    source: this.deleteTarget,
    computation: () => null,
  });
  readonly deleting = computed(() => this.deleteState()?.state === 'writing');
  readonly canDelete = computed(
    () =>
      this.deleteImpact() != null &&
      !hasBlockingConflict(this.deleteImpact()?.conflicts ?? []) &&
      !this.deleting(),
  );

  reload(): void {
    this.services.reload();
  }

  followFilter(source: Signal<ServiceFilter>): void {
    this.filterSource.set(source);
  }

  setFilter(filter: ServiceFilter): void {
    this.wantedFilter.set(filter);
    this.savedServiceId.set(null);
  }

  openNew(): void {
    if (this.saving()) {
      return;
    }
    this.savedServiceId.set(null);
    this.drawer.set({ replaces: null, vehicleText: null, startS: null });
    this.startTime.set(null);
    this.history.set(pathHistory.startPathHistory([]));
    this.pathAnnouncement.set('');
  }

  async openEditOf(serviceId: number): Promise<void> {
    const service = await this.gateway.get(serviceId).catch(() => null);
    if (service !== null && this.drawer() === null) {
      this.openEdit(service);
    }
  }

  openEdit(service: Service): void {
    if (this.saving()) {
      return;
    }
    this.savedServiceId.set(null);
    const vehicleText = service.vehicle_id.slice(1);
    this.drawer.set({ replaces: service, vehicleText, startS: service.start_s });
    this.startTime.set(timeOfDay(service.start_s));
    this.history.set(
      pathHistory.startPathHistory(
        service.path.map((node) => ({ nodeId: node.node_id, stopTimeS: node.stop_time_s })),
      ),
    );
    this.pathAnnouncement.set('');
  }

  closeDrawer(): void {
    if (this.saving()) {
      return;
    }
    this.endDrawer();
  }

  private endDrawer(): void {
    this.drawer.set(null);
    this.history.set(pathHistory.startPathHistory([]));
    this.pathAnnouncement.set('');
  }

  addNode(nodeId: string): void {
    if (this.saving() || !this.nextNodeIds().some((nextNodeId) => nextNodeId === nodeId)) {
      return;
    }
    this.history.update((history) =>
      pathHistory.addPathNode(history, {
        nodeId,
        stopTimeS: isPlatform(nodeId) ? defaultStopTimeS : null,
      }),
    );
    this.pathAnnouncement.set(
      `Added ${nodeId}. The path has ${plural(this.path().length, 'node')}.`,
    );
  }

  removeLastNode(): void {
    this.changePath(pathHistory.removeLastNode);
  }

  undo(): void {
    this.changePath(pathHistory.undo);
  }

  reset(): void {
    this.changePath(pathHistory.reset);
  }

  private changePath(change: (history: pathHistory.PathHistory) => pathHistory.PathHistory): void {
    if (!this.saving()) {
      this.history.update(change);
      this.pathAnnouncement.set('');
    }
  }

  setStopTime(index: number, stopTimeS: number | null): void {
    this.history.update((history) => pathHistory.setStopTime(history, index, stopTimeS));
  }

  async save(): Promise<void> {
    const drawer = this.drawer();
    const service = this.serviceInput();
    if (!this.canSave() || drawer === null || service === null) {
      return;
    }
    this.saveState.set({ state: 'writing' });
    try {
      const saved = await (drawer.replaces
        ? this.gateway.update(drawer.replaces.service_id, service)
        : this.gateway.create(service));
      this.savedServiceId.set(saved.service_id);
      this.saveState.set(null);
      this.endDrawer();
    } catch (error) {
      this.saveState.set({ state: 'failed', error: toErrorResponse(error) });
      this.dryRun.reload();
    } finally {
      this.services.reload();
    }
  }

  openDelete(service: Service): void {
    this.deleteTarget.set(service);
  }

  closeDelete(): void {
    this.deleteTarget.set(null);
  }

  async confirmDelete(): Promise<boolean> {
    const target = this.deleteTarget();
    if (!this.canDelete() || target === null) {
      return false;
    }
    this.deleteState.set({ state: 'writing' });
    try {
      await this.gateway.delete(target.service_id);
      this.deleteTarget.set(null);
      if (this.drawer()?.replaces?.service_id === target.service_id) {
        this.endDrawer();
      }
      return true;
    } catch (error) {
      this.deleteState.set({ state: 'failed', error: toErrorResponse(error) });
      this.deleteDryRun.reload();
      return false;
    } finally {
      this.services.reload();
    }
  }
}

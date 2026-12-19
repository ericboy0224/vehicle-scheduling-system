import { afterNextRender, Component, computed, ElementRef, inject, Injector } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { conflictTitles } from '../../data-access/gateways/conflicts-gateway';
import { isBlock, nodeKind } from '../../domain/track-graph';
import { clock, duration } from '../../shared/clock';
import { plural } from '../../shared/plural';
import { type CardActionEvent, GanttChart } from '../../shared/gantt-chart/gantt-chart';
import { prefersReducedMotion } from '../../shared/motion';
import {
  type Service,
  ScheduleViewerStore,
  type StationStop,
  type TimedPathNode,
  type View,
} from './schedule-viewer-store';
import { LoadFailure } from '../../shared/load-failure/load-failure';
import { conflictCount, isBlocking } from '../../shared/conflict-list/conflict-list';

interface GroupRow {
  kind: 'group';
  key: string;
  label: string;
}

interface ServiceRow {
  kind: 'service';
  key: string;
  service: Service;
  stops: string[];
  blockCount: number;
  open: boolean;
}

interface DetailRow {
  kind: 'detail';
  key: string;
  service: Service;
  summary: string;
}

interface StopRow {
  kind: 'stop';
  key: string;
  stop: StationStop;
}

type VehicleRow = GroupRow | ServiceRow | DetailRow;
type StationRow = GroupRow | StopRow;

@Component({
  imports: [
    LoadFailure,
    GanttChart,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIconButton,
    MatRow,
    MatRowDef,
    MatTable,
    RouterLink,
  ],
  providers: [ScheduleViewerStore],
  selector: 'app-schedule-viewer-page',
  styleUrl: './schedule-viewer-page.css',
  templateUrl: './schedule-viewer-page.html',
})
export class ScheduleViewerPage {
  readonly store = inject(ScheduleViewerStore);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly cardActions = [
    { name: 'table', label: 'Show in table' },
    { name: 'editor', label: 'Edit service' },
  ];
  protected readonly clock = clock;
  protected readonly conflictTitles = conflictTitles;
  protected readonly duration = duration;
  protected readonly plural = plural;
  protected readonly isBlocking = isBlocking;
  protected readonly bannerCount = computed(() => conflictCount(this.store.conflictList()));
  protected readonly bannerErrorCount = computed(
    () => this.store.conflictList().filter(isBlocking).length,
  );
  protected readonly bannerHint = computed(() => {
    const errors = this.bannerErrorCount();
    if (errors === this.store.conflictList().length) {
      return 'Fix them in the Schedule Editor.';
    }
    if (errors === 0) {
      return 'A warning does not block a save. Check it in the Schedule Editor.';
    }
    const fix = errors === 1 ? 'the conflict' : 'the conflicts';
    return `Fix ${fix} in the Schedule Editor. A warning does not block a save.`;
  });
  protected readonly nodeKind = nodeKind;
  protected readonly placeholders = [30, 45, 38, 50];

  protected readonly vehicleColumns = ['service', 'path', 'start', 'end', 'duration', 'toggle'];
  protected readonly stationColumns = [
    'platform',
    'arrival',
    'departure',
    'stopTime',
    'service',
    'vehicle',
    'ends',
  ];
  protected readonly pathColumns = ['index', 'node', 'kind', 'arrival', 'departure'];

  protected readonly loading = computed(
    () => this.store.shownServices() === undefined && this.store.services.isLoading(),
  );
  protected readonly isEmpty = computed(() => this.store.shownServices()?.length === 0);

  protected readonly vehicleRows = computed<VehicleRow[]>(() =>
    this.store.vehicleGroups().flatMap(([vehicleId, services]) => [
      {
        kind: 'group' as const,
        key: vehicleId,
        label: `${vehicleId} · ${plural(services.length, 'service')}`,
      },
      ...services.flatMap((service) => {
        const nodeIds = service.path.map((node) => node.node_id);
        const open = this.store.isOpen(service.service_id);
        const blockCount = nodeIds.filter(isBlock).length;
        const row: ServiceRow = {
          kind: 'service',
          key: `service-${service.service_id}`,
          service,
          stops: nodeIds.filter((nodeId) => !isBlock(nodeId)),
          blockCount,
          open,
        };
        if (!open) {
          return [row];
        }
        const platformCount = nodeIds.filter((nodeId) => nodeKind(nodeId) === 'platform').length;
        const detail: DetailRow = {
          kind: 'detail',
          key: `detail-${service.service_id}`,
          service,
          summary: `Service ${service.service_id} · ${service.vehicle_id} · ${plural(nodeIds.length, 'path node')} (${plural(blockCount, 'block')}, ${plural(platformCount, 'platform')})`,
        };
        return [row, detail];
      }),
    ]),
  );

  protected readonly stationRows = computed<StationRow[]>(() =>
    this.store.stationGroups().flatMap((group) => [
      {
        kind: 'group' as const,
        key: group.stationId,
        label: `Station ${group.stationId} · ${plural(group.stops.length, 'stop')}`,
      },
      ...group.stops.map((stop) => ({ kind: 'stop' as const, key: stop.key, stop })),
    ]),
  );

  protected readonly isGroup = (_index: number, row: VehicleRow | StationRow) =>
    row.kind === 'group';
  protected readonly isDetail = (_index: number, row: VehicleRow) => row.kind === 'detail';
  protected readonly trackRow = (_index: number, row: VehicleRow | StationRow) => row.key;
  protected readonly trackNode = (index: number) => index;

  protected setView(view: View): void {
    this.store.view.set(view);
  }

  protected act({ name, serviceId }: CardActionEvent): void {
    if (serviceId === null) {
      return;
    }
    if (name === 'editor') {
      void this.router.navigate(['/schedule-editor'], {
        queryParams: { q: serviceId, edit: serviceId },
      });
      return;
    }
    this.store.showInTable(serviceId);
    afterNextRender(
      () => {
        const row = this.element.nativeElement.querySelector<HTMLElement>(
          `tr[data-service="${serviceId}"]`,
        );
        row?.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'center',
        });
        row?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected nodeText(node: TimedPathNode): string {
    const kind = nodeKind(node.node_id);
    if (kind === 'platform') {
      return `Stop ${node.stop_time_s} s`;
    }
    return kind === 'block' ? `Block · ${node.departure_s - node.arrival_s} s` : 'Yard';
  }
}

import {
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  linkedSignal,
  type Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { type ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import {
  MatError,
  MatFormField,
  MatLabel,
  MatPrefix,
  MatSuffix,
} from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatDrawer, MatDrawerContainer, MatDrawerContent } from '@angular/material/sidenav';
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
import {
  MatTimepicker,
  MatTimepickerInput,
  MatTimepickerToggle,
} from '@angular/material/timepicker';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  editQueryOf,
  type FilterQuery,
  filterFromQuery,
  filterQueryOf,
  filterToQuery,
  isReversedRange,
  matchesService,
  maxQueryLength,
  noFilter,
  type ServiceFilter,
  searchTokens,
  unknownTokens,
} from '../../domain/filter';
import { minuteOfDay, timeOfDay } from '../../domain/time-of-day';
import { isBlock } from '../../domain/track-graph';
import { clock } from '../../shared/clock';
import {
  conflictCount,
  hasBlockingConflict,
  isBlocking,
} from '../../shared/conflict-list/conflict-list';
import { LoadFailure } from '../../shared/load-failure/load-failure';
import { plural } from '../../shared/plural';
import { DeleteDialog } from './delete-dialog';
import { GenerationDrawer } from './generation-drawer';
import { GenerationStore } from './generation-store';
import { type Service, ScheduleEditorStore } from './schedule-editor-store';
import { hourMinuteFormat, provideClockDateAdapter, ServiceDrawer } from './service-drawer';

interface ServiceRow {
  service: Service;
  stops: string;
  blockCount: number;
}

interface GroupRow {
  vehicleId: string;
  label: string;
}

type ListRow = GroupRow | ServiceRow | number;

export const searchUrlDelayMs = 300;

function timeField(minute: Signal<number | null>) {
  return linkedSignal<number | null, Date | null>({
    source: minute,
    computation: (fromS, previous) =>
      previous && minuteOfDay(previous.value) === fromS
        ? previous.value
        : fromS === null
          ? null
          : timeOfDay(fromS),
  });
}

@Component({
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
  imports: [
    LoadFailure,
    FormsModule,
    MatButton,
    MatCell,
    MatChipListbox,
    MatChipOption,
    MatCellDef,
    MatColumnDef,
    MatDrawer,
    MatDrawerContainer,
    MatDrawerContent,
    MatError,
    MatFormField,
    GenerationDrawer,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIconButton,
    MatInput,
    MatLabel,
    MatPrefix,
    MatRow,
    MatRowDef,
    MatSuffix,
    MatTable,
    MatTimepicker,
    MatTimepickerInput,
    MatTimepickerToggle,
    ServiceDrawer,
  ],
  providers: [ScheduleEditorStore, GenerationStore, provideClockDateAdapter(hourMinuteFormat)],
  selector: 'app-schedule-editor-page',
  styleUrl: './schedule-editor-page.css',
  templateUrl: './schedule-editor-page.html',
})
export class ScheduleEditorPage {
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly store = inject(ScheduleEditorStore);
  readonly generation = inject(GenerationStore);
  private readonly drawerChanged = computed(
    () => this.store.hasChange() || (this.generation.open() && this.generation.hasChange()),
  );
  readonly unsavedCount = computed(() => (this.drawerChanged() ? 1 : 0));
  protected readonly clock = clock;
  protected readonly plural = plural;
  protected readonly hasBlockingConflict = hasBlockingConflict;
  protected readonly conflictNote = computed(() => {
    const conflicts = this.store.conflicts.current();
    const marks = [
      hasBlockingConflict(conflicts) ? 'A red mark shows each service of a conflict.' : '',
      !conflicts.every(isBlocking) ? 'A yellow mark shows each service of a warning.' : '',
    ];
    return [`${conflictCount(conflicts)} in the schedule.`, ...marks].filter(Boolean).join(' ');
  });
  protected readonly maxQueryLength = maxQueryLength;

  protected readonly drawerOpen = computed(
    () => this.store.drawer() !== null || this.generation.open(),
  );
  protected readonly columns = ['service', 'vehicle', 'path', 'start', 'end', 'actions'];
  protected readonly selectedServiceId = computed(
    () => this.store.drawer()?.replaces?.service_id ?? null,
  );
  protected readonly fromTime = timeField(computed(() => this.store.filter().fromS));
  protected readonly toTime = timeField(computed(() => this.store.filter().toS));
  protected readonly vehicleCounts = computed(() =>
    this.store.vehicleGroups().map((group) => ({
      vehicleId: group.vehicleId,
      count: group.services.length,
    })),
  );
  protected readonly listRows = computed<ListRow[]>(() => {
    if (this.store.shownServices() === undefined && this.store.services.isLoading()) {
      return [30, 45, 38, 50, 33];
    }
    const filterActive = this.store.filterActive();
    return this.store.filteredGroups().flatMap((group) => [
      {
        vehicleId: group.vehicleId,
        label: filterActive
          ? `${group.vehicleId} · ${group.services.length} of ${plural(group.total, 'service')}`
          : `${group.vehicleId} · ${plural(group.total, 'service')}`,
      },
      ...group.services.map((service) => {
        const nodeIds = service.path.map((node) => node.node_id);
        return {
          service,
          stops: nodeIds.filter((nodeId) => !isBlock(nodeId)).join(' → '),
          blockCount: nodeIds.filter(isBlock).length,
        };
      }),
    ]);
  });
  protected readonly isEmpty = computed(() => this.store.shownServices()?.length === 0);
  protected readonly noMatch = computed(
    () => this.store.serviceList().length > 0 && this.store.filteredCount() === 0,
  );
  protected readonly reversedRange = computed(() => isReversedRange(this.store.filter()));
  protected readonly rangeMatcher: ErrorStateMatcher = {
    isErrorState: (control) =>
      this.reversedRange() || !!(control?.invalid && (control.dirty || control.touched)),
  };
  protected readonly noMatchReason = computed(() => {
    if (this.reversedRange()) {
      return 'From is after To. Set From at or before To.';
    }
    const { query, vehicleIds } = this.store.filter();
    if (searchTokens(query).length === 0) {
      return vehicleIds.length > 0
        ? 'No service of the chosen vehicles runs in this time range.'
        : 'No service runs in this time range.';
    }
    const queryOnly = { ...noFilter, query };
    const found = this.store
      .serviceList()
      .filter((service) => matchesService(service, queryOnly)).length;
    if (found > 0) {
      return `Search “${query.trim()}” finds ${plural(found, 'service')}, but the vehicle chips or the time range hide ${found === 1 ? 'it' : 'them'}.`;
    }
    const [unknownToken] = unknownTokens(query);
    const search = `Search “${query.trim()}” finds no service.`;
    return unknownToken
      ? `${search} “${unknownToken}” is not a service ID, a vehicle, a node, or a station.`
      : `${search} A service matches when its ID starts with the number, or its path holds the node or a platform of the station.`;
  });

  private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });

  private urlTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.store.followFilter(computed(() => filterFromQuery(filterQueryOf(this.queryParams()))));
    const editId = editQueryOf(this.route.snapshot.queryParamMap);
    if (editId !== null) {
      void this.store.openEditOf(editId).then(() =>
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { edit: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        }),
      );
    }
    inject(DestroyRef).onDestroy(() => clearTimeout(this.urlTimer));
  }

  protected changeFilter(change: Partial<ServiceFilter>): void {
    this.store.setFilter({ ...this.store.filter(), ...change });
    this.writeUrl();
  }

  protected typeSearch(query: string): void {
    this.store.setFilter({ ...this.store.filter(), query });
    clearTimeout(this.urlTimer);
    this.urlTimer = setTimeout(() => this.writeUrl(), searchUrlDelayMs);
  }

  private writeUrl(): void {
    clearTimeout(this.urlTimer);
    const queryParams: FilterQuery = filterToQuery(this.store.filter());
    void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
  }

  protected changeTime(field: 'fromS' | 'toS', time: Date | null): void {
    (field === 'fromS' ? this.fromTime : this.toTime).set(time);
    this.changeFilter({ [field]: minuteOfDay(time) });
  }

  protected clearFilters(): void {
    this.changeFilter(noFilter);
  }

  protected clearSearchOnEscape(event: Event): void {
    if (!this.drawerOpen() && this.store.filter().query !== '') {
      event.preventDefault();
      this.changeFilter({ query: '' });
    }
  }

  protected readonly isPlaceholder = (_index: number, row: ListRow) => typeof row === 'number';
  protected readonly isGroup = (_index: number, row: ListRow) =>
    typeof row === 'object' && 'vehicleId' in row;
  protected readonly trackRow = (index: number, row: ListRow) => {
    if (typeof row === 'number') {
      return index;
    }
    return 'vehicleId' in row ? row.vehicleId : row.service.service_id;
  };

  protected closeOnEscape(event: Event): void {
    const popupOpen = (event.target as Element).closest('[aria-expanded="true"]') !== null;
    if (event.defaultPrevented || popupOpen) {
      return;
    }
    if (this.store.drawer() !== null && !this.store.hasChange()) {
      this.store.closeDrawer();
    } else if (this.generation.open() && !this.generation.hasChange()) {
      this.generation.closeDrawer();
    }
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.drawerChanged()) {
      event.preventDefault();
    }
  }

  protected closeDrawers(): void {
    this.store.closeDrawer();
    this.generation.closeDrawer();
  }

  protected async openDelete(service: Service): Promise<void> {
    this.store.openDelete(service);
    const dialogRef = this.dialog.open(DeleteDialog, {
      injector: this.injector,
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      ariaLabelledBy: 'delete-title',
    });
    await firstValueFrom(dialogRef.afterClosed());
    this.store.closeDelete();
  }
}

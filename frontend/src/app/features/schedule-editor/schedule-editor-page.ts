import { Component, computed, inject, Injector } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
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
import { firstValueFrom } from 'rxjs';
import { isBlock } from '../../domain/track-graph';
import { clock } from '../../shared/clock';
import { plural } from '../../shared/plural';
import { DeleteDialog } from './delete-dialog';
import { GenerationDrawer } from './generation-drawer';
import { GenerationStore } from './generation-store';
import { type Service, ScheduleEditorStore, type VehicleGroup } from './schedule-editor-store';
import { ServiceDrawer } from './service-drawer';

interface ServiceRow {
  service: Service;
  stops: string;
  blockCount: number;
}

type ListRow = VehicleGroup | ServiceRow | number;

@Component({
  imports: [
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatDrawer,
    MatDrawerContainer,
    MatDrawerContent,
    GenerationDrawer,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIconButton,
    MatRow,
    MatRowDef,
    MatTable,
    ServiceDrawer,
  ],
  providers: [ScheduleEditorStore, GenerationStore],
  selector: 'app-schedule-editor-page',
  styleUrl: './schedule-editor-page.css',
  templateUrl: './schedule-editor-page.html',
})
export class ScheduleEditorPage {
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  readonly store = inject(ScheduleEditorStore);
  readonly generation = inject(GenerationStore);
  protected readonly clock = clock;
  protected readonly plural = plural;

  protected readonly drawerOpen = computed(
    () => this.store.drawer() !== null || this.generation.open(),
  );
  protected readonly columns = ['service', 'vehicle', 'path', 'start', 'end', 'actions'];
  protected readonly selectedServiceId = computed(
    () => this.store.drawer()?.replaces?.service_id ?? null,
  );
  protected readonly listRows = computed<ListRow[]>(() => {
    if (this.store.shownServices() === undefined && this.store.services.isLoading()) {
      return [30, 45, 38, 50, 33];
    }
    return this.store.vehicleGroups().flatMap((group) => [
      group,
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

import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { conflictTitles } from '../../data-access/gateways/conflicts-gateway';
import { ConflictList, hasBlockingConflict } from '../../shared/conflict-list/conflict-list';
import { ScheduleEditorStore } from './schedule-editor-store';

@Component({
  imports: [
    ConflictList,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
  ],
  selector: 'app-delete-dialog',
  styles: `
    .hint {
      color: #44474e;
      margin: 0 0 8px;
    }
    .spinner {
      display: inline-block;
      width: 14px;
      height: 14px;
      border: 2px solid #c4c6d0;
      border-top-color: #005cbb;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      vertical-align: middle;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
  `,
  template: `
    @let target = store.deleteTarget();
    <h2 mat-dialog-title id="delete-title">Delete service {{ target?.service_id }}?</h2>
    <mat-dialog-content>
      @if (store.deleteDryRun.isLoading()) {
        <p class="hint" role="status"><span class="spinner" aria-hidden="true"></span> Checking…</p>
      } @else if (store.deleteDryRunError(); as error) {
        <app-conflict-list [error]="error" errorTitle="The check failed" />
      } @else if (store.deleteImpact(); as impact) {
        @if (impact.conflicts.length > 0) {
          <app-conflict-list [conflicts]="impact.conflicts" [conflictTitles]="conflictTitles" />
        }
        @if (hasBlockingConflict(impact.conflicts)) {
          <p class="hint">
            Change or delete the other services of the conflict first, then delete service
            {{ target?.service_id }}.
          </p>
        }
      }
      @if (store.deleteState(); as deleteState) {
        @if (deleteState.state === 'failed') {
          <app-conflict-list [error]="deleteState.error" errorTitle="The delete failed" />
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" mat-dialog-close [disabled]="store.deleting()">Cancel</button>
      <button matButton="filled" type="button" [disabled]="!store.canDelete()" (click)="delete()">
        Delete
      </button>
    </mat-dialog-actions>
  `,
})
export class DeleteDialog {
  protected readonly conflictTitles = conflictTitles;
  protected readonly hasBlockingConflict = hasBlockingConflict;
  private readonly dialogRef = inject(MatDialogRef<DeleteDialog>);
  protected readonly store = inject(ScheduleEditorStore);

  protected async delete(): Promise<void> {
    this.dialogRef.disableClose = true;
    const deleted = await this.store.confirmDelete();
    this.dialogRef.disableClose = false;
    if (deleted) {
      this.dialogRef.close();
    }
  }
}

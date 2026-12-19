import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { plural } from '../../shared/plural';
import { ConflictList } from '../../shared/conflict-list/conflict-list';
import { GenerationStore } from './generation-store';

@Component({
  imports: [
    ConflictList,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
  ],
  selector: 'app-replace-dialog',
  styles: `
    p {
      margin: 0 0 10px;
      line-height: 1.5;
    }
    ul {
      margin: 0 0 12px;
      padding-left: 20px;
    }
  `,
  template: `
    @let preview = store.preview();
    <h2 mat-dialog-title id="replace-title">Replace the whole schedule?</h2>
    <mat-dialog-content>
      @if (preview) {
        <p>Apply changes the schedule in one step:</p>
        <ul>
          <li>
            Removes <b>{{ plural(preview.removed_service_count, 'existing service') }}</b>.
          </li>
          <li>
            Adds <b>{{ plural(preview.services.length, 'generated service') }}</b> for
            {{ plural(preview.fleet_size, 'vehicle') }}.
          </li>
        </ul>
        <p>You cannot undo this. The backend checks for conflicts again before it saves.</p>
      }
      @if (store.applyState(); as applyState) {
        @if (applyState.state === 'failed') {
          <app-conflict-list [error]="applyState.error" errorTitle="The apply failed" />
          <p>The schedule did not change. Close this dialog and preview again.</p>
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" mat-dialog-close [disabled]="store.applying()">Cancel</button>
      <button matButton="filled" type="button" [disabled]="!store.canApply()" (click)="replace()">
        Replace schedule
      </button>
    </mat-dialog-actions>
  `,
})
export class ReplaceDialog {
  private readonly dialogRef = inject(MatDialogRef<ReplaceDialog>);
  protected readonly store = inject(GenerationStore);
  protected readonly plural = plural;

  protected async replace(): Promise<void> {
    this.dialogRef.disableClose = true;
    const applied = await this.store.apply();
    this.dialogRef.disableClose = false;
    if (applied) {
      this.dialogRef.close();
    }
  }
}

import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { plural } from '../../shared/plural';

@Component({
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  selector: 'app-leave-dialog',
  styles: `
    .leave {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
    mat-dialog-actions {
      gap: 8px;
    }
  `,
  template: `
    <h2 mat-dialog-title>Leave without saving?</h2>
    <mat-dialog-content>
      You have {{ plural(unsavedCount, 'unsaved change') }}. If you leave this page,
      {{ unsavedCount === 1 ? 'it is' : 'they are' }} lost.
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="false">Stay</button>
      <button matButton="filled" class="leave" type="button" [mat-dialog-close]="true">
        Leave
      </button>
    </mat-dialog-actions>
  `,
})
export class LeaveDialog {
  protected readonly unsavedCount = inject<number>(MAT_DIALOG_DATA);
  protected readonly plural = plural;
}

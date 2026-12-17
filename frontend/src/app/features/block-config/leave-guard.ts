import { inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { type CanDeactivateFn } from '@angular/router';
import { map } from 'rxjs';
import { type BlockConfigPage } from './block-config-page';
import { LeaveDialog } from './leave-dialog';

export const leaveGuard: CanDeactivateFn<BlockConfigPage> = (page) => {
  const unsavedCount = page.store.unsavedCount();
  if (unsavedCount === 0) {
    return true;
  }
  return inject(MatDialog)
    .open<LeaveDialog, number, boolean>(LeaveDialog, { data: unsavedCount, width: '440px' })
    .afterClosed()
    .pipe(map((leave) => leave === true));
};

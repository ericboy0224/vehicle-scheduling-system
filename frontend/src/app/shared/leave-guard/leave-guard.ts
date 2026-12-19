import { inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { type CanDeactivateFn } from '@angular/router';
import { map } from 'rxjs';
import { LeaveDialog } from './leave-dialog';

export interface UnsavedPage {
  unsavedCount(): number;
}

function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}

export const leaveGuard: CanDeactivateFn<UnsavedPage> = (page, _route, current, next) => {
  const unsavedCount = page.unsavedCount();
  if (unsavedCount === 0 || pathOf(current.url) === pathOf(next.url)) {
    return true;
  }
  return inject(MatDialog)
    .open<LeaveDialog, number, boolean>(LeaveDialog, { data: unsavedCount, width: '440px' })
    .afterClosed()
    .pipe(map((leave) => leave === true));
};

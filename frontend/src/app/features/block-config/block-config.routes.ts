import { type Routes } from '@angular/router';
import { BlockConfigPage } from './block-config-page';
import { leaveGuard } from './leave-guard';

export const blockConfigRoutes: Routes = [
  { path: '', component: BlockConfigPage, canDeactivate: [leaveGuard] },
];

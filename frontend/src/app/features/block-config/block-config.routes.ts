import { type Routes } from '@angular/router';
import { BlockConfigPage } from './block-config-page';
import { leaveGuard } from '../../shared/leave-guard/leave-guard';

export const blockConfigRoutes: Routes = [
  { path: '', component: BlockConfigPage, canDeactivate: [leaveGuard] },
];

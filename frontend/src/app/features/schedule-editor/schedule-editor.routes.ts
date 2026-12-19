import { type Routes } from '@angular/router';
import { leaveGuard } from '../../shared/leave-guard/leave-guard';
import { filterQueryGuard } from './filter-query-guard';
import { ScheduleEditorPage } from './schedule-editor-page';

export const scheduleEditorRoutes: Routes = [
  {
    path: '',
    component: ScheduleEditorPage,
    canActivate: [filterQueryGuard],
    canDeactivate: [leaveGuard],
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
  },
];

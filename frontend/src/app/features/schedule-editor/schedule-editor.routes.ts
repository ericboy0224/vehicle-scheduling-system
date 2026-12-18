import { type Routes } from '@angular/router';
import { filterQueryGuard } from './filter-query-guard';
import { ScheduleEditorPage } from './schedule-editor-page';

export const scheduleEditorRoutes: Routes = [
  {
    path: '',
    component: ScheduleEditorPage,
    canActivate: [filterQueryGuard],
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
  },
];

import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'schedule-viewer' },
  {
    path: 'schedule-viewer',
    title: 'Schedule Viewer',
    loadComponent: () =>
      import('./features/schedule-viewer/schedule-viewer-page').then((m) => m.ScheduleViewerPage),
  },
  {
    path: 'schedule-editor',
    title: 'Schedule Editor',
    loadComponent: () =>
      import('./features/schedule-editor/schedule-editor-page').then((m) => m.ScheduleEditorPage),
  },
  {
    path: 'block-config',
    title: 'Block Configuration',
    loadChildren: () =>
      import('./features/block-config/block-config.routes').then((m) => m.blockConfigRoutes),
  },
  {
    path: 'playback',
    title: 'Playback',
    loadComponent: () => import('./features/playback/playback-page').then((m) => m.PlaybackPage),
  },
];

import { Component, computed, inject, resource } from '@angular/core';
import { MatToolbar } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { HealthGateway } from './data-access/gateways/health-gateway';
import { ScheduleEventsGateway } from './data-access/gateways/schedule-events-gateway';

@Component({
  imports: [MatToolbar, RouterLink, RouterLinkActive, RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  private readonly healthGateway = inject(HealthGateway);
  private readonly health = resource({ loader: () => this.healthGateway.read() });
  protected readonly liveUpdatesStopped = inject(ScheduleEventsGateway).stopped;
  readonly backendStatus = computed(() => {
    if (this.health.hasValue()) {
      return this.health.value().status;
    }
    return this.health.error() ? 'unreachable' : 'checking';
  });
  protected readonly pages = [
    { path: '/schedule-viewer', title: 'Schedule Viewer' },
    { path: '/schedule-editor', title: 'Schedule Editor' },
    { path: '/block-config', title: 'Block Configuration' },
    { path: '/playback', title: 'Playback' },
  ];
}

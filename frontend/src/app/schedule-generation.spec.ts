import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { ApplicationInitStatus, signal, type Type, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { apiBaseUrl } from './core/api-base-url';
import { provideGeneratedClient } from './data-access/generated-client';
import { ScheduleEventsGateway } from './data-access/gateways/schedule-events-gateway';
import { ScheduleEditorPage } from './features/schedule-editor/schedule-editor-page';
import { ScheduleViewerPage } from './features/schedule-viewer/schedule-viewer-page';

const servicesUrl = `${apiBaseUrl}/services`;
const generationsUrl = `${apiBaseUrl}/schedule-generations`;

function yardService(serviceId: number | null, vehicleId: string, startS: number) {
  return {
    service_id: serviceId,
    vehicle_id: vehicleId,
    start_s: startS,
    end_s: startS + 30,
    path: [
      { node_id: 'Y', stop_time_s: null, arrival_s: startS, departure_s: startS },
      { node_id: 'B1', stop_time_s: null, arrival_s: startS, departure_s: startS + 30 },
      { node_id: 'P1A', stop_time_s: 0, arrival_s: startS + 30, departure_s: startS + 30 },
    ],
  };
}

const oldServices = [yardService(101, 'V9', 3600)];
const generated = [yardService(null, 'V1', 28770)];
const saved = [yardService(201, 'V1', 28770)];
const preview = {
  interval_s: 300,
  spacing_s: 300,
  fleet_size: 1,
  services: generated,
  station_waits: [],
  conflicts: [],
  removed_service_count: 1,
};

describe('Schedule generation across pages', () => {
  let httpTesting: HttpTestingController;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;
  const fixtures: ComponentFixture<unknown>[] = [];

  beforeEach(async () => {
    version = signal<string | undefined>('a-0');
    connections = signal(0);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGeneratedClient(),
        provideRouter([]),
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixtures.length = 0;
    httpTesting.verify();
  });

  async function settle() {
    for (let round = 0; round < 3; round += 1) {
      fixtures.forEach((fixture) => fixture.detectChanges());
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  async function reply(
    method: string,
    url: string,
    body: object,
    status = 200,
    scheduleVersion = 'a-0',
  ): Promise<TestRequest> {
    const request = await vi.waitFor(() =>
      httpTesting.expectOne(
        (candidate) => candidate.method === method && candidate.url === `${apiBaseUrl}${url}`,
      ),
    );
    request.flush(body, {
      status,
      statusText: 'OK',
      headers: { 'Schedule-Version': scheduleVersion },
    });
    await settle();
    return request;
  }

  async function click(name: string) {
    const found = await vi.waitFor(() => {
      const candidate = Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.replace(/\s+/g, ' ').trim() === name && !button.disabled,
      );
      expect(candidate).toBeDefined();
      return candidate as HTMLButtonElement;
    });
    found.click();
    await settle();
  }

  function open<T>(page: Type<T>): HTMLElement {
    const fixture = TestBed.createComponent(page);
    fixtures.push(fixture);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('should show the applied schedule in the Schedule Viewer after the schedule event', async () => {
    const viewer = open(ScheduleViewerPage);
    await reply('GET', '/services', oldServices);
    await reply('GET', '/conflicts', []);
    open(ScheduleEditorPage);
    await reply('GET', '/blocks', [{ block_id: 'B1', traversal_time_s: 30 }]);
    await reply('GET', '/services', oldServices);
    await reply('GET', '/conflicts', []);
    expect(viewer.textContent).toContain('V9');

    await click('Generate schedule');
    await reply('GET', '/schedule-generations/minimum-interval', { minimum_interval_s: 140 });
    await click('Preview');
    await reply('POST', '/schedule-generations/dry-run', preview);
    await click('Apply');
    await click('Replace schedule');
    await reply('POST', '/schedule-generations', saved, 201);
    version.set('a-1');
    await settle();
    const reads = await vi.waitFor(() => {
      const found = httpTesting.match(
        (candidate) => candidate.method === 'GET' && candidate.url === servicesUrl,
      );
      expect(found).toHaveLength(2);
      return found;
    });
    reads.forEach((read) => read.flush(saved, { headers: { 'Schedule-Version': 'a-1' } }));
    await settle();
    const conflictReads = await vi.waitFor(() => {
      const found = httpTesting.match(
        (candidate) => candidate.method === 'GET' && candidate.url === `${apiBaseUrl}/conflicts`,
      );
      expect(found).toHaveLength(2);
      return found;
    });
    conflictReads.forEach((read) => read.flush([], { headers: { 'Schedule-Version': 'a-1' } }));
    await settle();

    expect(viewer.textContent).toContain('V1');
    expect(viewer.textContent).not.toContain('V9');
    httpTesting.expectNone(generationsUrl);
  });
});

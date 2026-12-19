import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { ApplicationInitStatus, signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { apiBaseUrl } from '../../core/api-base-url';
import { provideGeneratedClient } from '../../data-access/generated-client';
import { type GenerationPreview } from '../../data-access/gateways/generation-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { ConflictsGateway } from '../../data-access/gateways/conflicts-gateway';
import { type TimedService } from '../../data-access/gateways/services-gateway';
import { ScheduleEditorPage } from './schedule-editor-page';
import { type Service } from './schedule-editor-store';

const servicesUrl = `${apiBaseUrl}/services`;
const blocksUrl = `${apiBaseUrl}/blocks`;
const generationsUrl = `${apiBaseUrl}/schedule-generations`;
const minimumUrl = `${generationsUrl}/minimum-interval`;
const dryRunUrl = `${generationsUrl}/dry-run`;

function timed(serviceId: number | null, vehicleId: string, startS: number, nodeIds: string[]) {
  let time = startS;
  const path = nodeIds.map((nodeId) => {
    const stay = nodeId.startsWith('B') ? 30 : nodeId.startsWith('P') ? 60 : 0;
    const node = {
      node_id: nodeId,
      stop_time_s: nodeId.startsWith('P') ? 60 : null,
      arrival_s: time,
      departure_s: time + stay,
    };
    time += stay;
    return node;
  });
  return { service_id: serviceId, vehicle_id: vehicleId, start_s: startS, end_s: time, path };
}

const oldServices = [timed(101, 'V9', 3600, ['Y', 'B2', 'P1B']) as Service];
const loop = [
  'P1A',
  'B3',
  'B5',
  'P2A',
  'B6',
  'B7',
  'P3A',
  'B10',
  'B11',
  'P2B',
  'B12',
  'B13',
  'P1A',
];
const generated: TimedService[] = [
  timed(null, 'V1', 28770, ['Y', 'B1', 'P1A']),
  timed(null, 'V1', 28800, loop),
  timed(null, 'V1', 29280, ['P1A', 'B1', 'Y']),
];
const preview: GenerationPreview = {
  interval_s: 300,
  spacing_s: 300,
  fleet_size: 1,
  services: generated,
  station_waits: [
    { station_id: 'S1', first_departure_s: 28800, maximum_wait_s: 300, within_interval: true },
    { station_id: 'S2', first_departure_s: 28920, maximum_wait_s: 240, within_interval: true },
    { station_id: 'S3', first_departure_s: 29040, maximum_wait_s: 300, within_interval: true },
  ],
  conflicts: [],
  removed_service_count: 1,
};
const occupancy = {
  kind: 'occupancy' as const,
  message: 'V1 (new service) and V3 (new service) are in B1 at the same time, 08:58:30 – 08:59:00.',
  service_ids: [null, null],
  vehicle_ids: ['V1', 'V3'],
  node_ids: ['B1'],
  start_s: 28770,
  end_s: 28800,
  block_ids: [],
  level: 'error' as const,
};

describe('Generation drawer', () => {
  let fixture: ComponentFixture<ScheduleEditorPage>;
  let element: HTMLElement;
  let httpTesting: HttpTestingController;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;

  beforeEach(async () => {
    version = signal<string | undefined>(undefined);
    connections = signal(0);
    TestBed.configureTestingModule({
      imports: [ScheduleEditorPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGeneratedClient(),
        provideRouter([]),
        { provide: ScheduleEventsGateway, useValue: { version, connections } },
        {
          provide: ConflictsGateway,
          useValue: { list: () => Promise.resolve({ conflicts: [], version: null }) },
        },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ScheduleEditorPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => httpTesting.verify());

  async function settle() {
    for (let round = 0; round < 3; round += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  async function reply(
    method: string,
    url: string,
    body: object | null,
    status = 200,
    scheduleVersion: string | null = 'a-0',
  ): Promise<TestRequest> {
    const request = await vi.waitFor(() =>
      httpTesting.expectOne((candidate) => candidate.method === method && candidate.url === url),
    );
    request.flush(body, {
      status,
      statusText: status < 300 ? 'OK' : 'Error',
      headers: scheduleVersion === null ? {} : { 'Schedule-Version': scheduleVersion },
    });
    await settle();
    return request;
  }

  function text(root: Element | null): string {
    return root?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function button(name: string, root: ParentNode = document): HTMLButtonElement {
    const found = Array.from(root.querySelectorAll('button')).find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
    if (!found) {
      throw new Error(`No button named ${name}`);
    }
    return found;
  }

  async function click(name: string, root: ParentNode = document) {
    button(name, root).click();
    fixture.detectChanges();
    await settle();
  }

  function drawer(): HTMLElement {
    return element.querySelector('app-generation-drawer') as HTMLElement;
  }

  async function type(id: string, value: string) {
    const field = drawer().querySelector(`#${id}`) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  }

  function dialog(): Promise<HTMLElement> {
    return vi.waitFor(() => {
      const found = document.querySelector('mat-dialog-container');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
  }

  async function openDrawer() {
    await reply('GET', blocksUrl, [{ block_id: 'B1', traversal_time_s: 30 }]);
    await reply('GET', servicesUrl, oldServices);
    await click('Generate schedule');
    await reply('GET', minimumUrl, { minimum_interval_s: 140 });
  }

  it('should guard a route change and a reload while the generation input has a change', async () => {
    await openDrawer();
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([fixture.componentInstance.unsavedCount(), unload()]).toEqual([0, false]);
    await type('interval-minutes', '6');
    expect([fixture.componentInstance.unsavedCount(), unload()]).toEqual([1, true]);
  });

  async function previewWith(body: GenerationPreview) {
    await click('Preview', drawer());
    return reply('POST', dryRunUrl, body, 200, 'a-0');
  }

  it('should open with the example values and the minimum interval', async () => {
    await openDrawer();

    expect(text(drawer().querySelector('h2'))).toBe('Generate schedule');
    expect((drawer().querySelector('#interval-minutes') as HTMLInputElement).value).toBe('5');
    expect((drawer().querySelector('#start-time') as HTMLInputElement).value).toBe('08:00:00');
    expect((drawer().querySelector('#end-time') as HTMLInputElement).value).toBe('18:00:00');
    expect(text(drawer())).toContain(
      'Minimum 2 min 20 s, from the traversal times and the 60 s stop time.',
    );
    expect(button('Preview', drawer()).disabled).toBe(false);
    expect(button('Apply', drawer()).disabled).toBe(true);
  });

  it('should show the preview and clear it when any input changes', async () => {
    await openDrawer();
    const request = await previewWith(preview);

    expect(request.request.body).toEqual({ interval_s: 300, start_s: 28800, end_s: 64800 });
    expect(
      Array.from(drawer().querySelectorAll('.stat')).map((stat) =>
        Array.from(stat.children).map(text).join(' '),
      ),
    ).toEqual([
      'Fleet size 1 vehicle',
      'Services 3 1 loop · 2 yard services',
      'Spacing 5 min 0 s Interval 5 min 0 s',
      'Schedule span 07:59:30 – 08:09:30',
    ]);
    expect(text(drawer())).toContain('S1 08:00:00 5 min 0 s 5 min 0 s ✓ At or below the interval');
    expect(text(drawer())).toContain(
      'Replaces 1 existing service. Apply removes them and adds 3 services.',
    );
    expect(drawer().querySelectorAll('.lane')).toHaveLength(1);
    expect(button('Apply', drawer()).disabled).toBe(false);

    for (const [id, value] of [
      ['interval-seconds', '30'],
      ['start-time', '08:30:00'],
      ['end-time', '17:00:00'],
      ['interval-minutes', '6'],
    ]) {
      await type(id, value);
      expect(text(drawer())).toContain('Press Preview to generate a schedule');
      expect(button('Apply', drawer()).disabled).toBe(true);
      await previewWith(preview);
      expect(button('Apply', drawer()).disabled).toBe(false);
    }
  });

  it('should send an interval below the minimum and show the field error of the backend', async () => {
    await openDrawer();
    await type('interval-minutes', '2');
    await type('interval-seconds', '19');

    expect(text(drawer())).not.toContain('Enter an interval of at least');
    expect(button('Preview', drawer()).disabled).toBe(false);
    await click('Preview', drawer());
    await reply(
      'POST',
      dryRunUrl,
      {
        code: 'validation_error',
        message: 'Enter an interval of at least 2 min 20 s.',
        field_errors: [
          { field: 'interval_s', message: 'Enter an interval of at least 2 min 20 s.' },
        ],
      },
      422,
    );

    expect(text(drawer())).toContain('Enter an interval of at least 2 min 20 s.');
    expect(drawer().querySelectorAll('.mat-form-field-invalid')).toHaveLength(2);
    expect(button('Preview', drawer()).disabled).toBe(true);
    expect(button('Apply', drawer()).disabled).toBe(true);

    await type('interval-seconds', '20');
    expect(text(drawer())).not.toContain('Enter an interval of at least');
    expect(button('Preview', drawer()).disabled).toBe(false);
  });

  it('should show the verdict of the backend for each station wait', async () => {
    await openDrawer();
    await previewWith({
      ...preview,
      station_waits: [
        { station_id: 'S1', first_departure_s: 28800, maximum_wait_s: 120, within_interval: false },
        { station_id: 'S2', first_departure_s: 28920, maximum_wait_s: 400, within_interval: true },
        { station_id: 'S3', first_departure_s: 29040, maximum_wait_s: 300, within_interval: true },
      ],
    });

    const rows = Array.from(drawer().querySelectorAll('table.waits tbody tr')).map(text);
    expect(rows[0]).toContain('✕ Above the interval');
    expect(rows[1]).toContain('✓ At or below the interval');
  });

  it('should draw the preview in the shared Gantt chart at the scale floor', async () => {
    await openDrawer();
    await previewWith({ ...preview, services: [...generated, timed(null, 'V1', 64200, loop)] });

    const chart = drawer().querySelector('app-gantt-chart') as HTMLElement;
    expect(text(chart.querySelector('.toolbar b'))).toBe('Generated services by vehicle');
    expect(chart.querySelector('app-overview-strip')).not.toBeNull();
    expect(
      Array.from(chart.querySelectorAll('mat-button-toggle')).map((toggle) => text(toggle)),
    ).toEqual(['30 min', '15 min', '5 min']);
    const scroller = chart.querySelector('.scroller') as HTMLElement;
    expect(scroller.style.getPropertyValue('--track-width')).toBe('3780px');
    const bars = Array.from(chart.querySelectorAll<HTMLElement>('button.bar'));
    expect(bars.map((bar) => (bar.querySelector('.fill') as HTMLElement).style.width)).toEqual([
      '9px',
      '54px',
      '9px',
      '54px',
    ]);
    expect(bars[1].getAttribute('aria-label')).toBe('P1A → P1A, V1, 08:00:00 to 08:09:00');
    expect(bars.map((bar) => text(bar))).toEqual(['', 'Loop', '', 'Loop']);
    expect(text(drawer().querySelector('.chart-note'))).toBe(
      'These services are not saved yet, so their bars have no service ID.',
    );
    expect(button('Follow now', chart).getAttribute('aria-pressed')).toBe('false');
  });

  it('should open a preview card with the kind, Not saved yet, and only Zoom to service', async () => {
    await openDrawer();
    await previewWith(preview);
    const chart = drawer().querySelector('app-gantt-chart') as HTMLElement;
    const loopBar = Array.from(chart.querySelectorAll<HTMLElement>('button.bar'))[1];
    loopBar.click();
    await settle();
    const card = chart.querySelector('app-bar-card');
    expect(text(card?.querySelector('.head') ?? null)).toBe('LoopNot saved yet · P1A → P1A ✕');
    expect(text(card?.querySelector('.meta') ?? null)).toBe(
      'VehicleV1Start08:00:00End08:09:00Duration9m 00s',
    );
    expect(Array.from(card?.querySelectorAll('.actions button') ?? []).map(text)).toEqual([
      'Zoom to service',
    ]);
    const first = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    loopBar.dispatchEvent(first);
    await settle();
    expect(first.defaultPrevented).toBe(true);
    expect(chart.querySelector('app-bar-card')).toBeNull();
    const second = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    loopBar.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
  });

  it('should mark each yard gap of a vehicle, also a short one', async () => {
    await openDrawer();
    await previewWith({
      ...preview,
      services: [
        ...generated,
        timed(null, 'V1', 29880, ['Y', 'B1', 'P1A']),
        timed(null, 'V1', 29910, loop),
        timed(null, 'V1', 30390, ['P1A', 'B1', 'Y']),
      ],
    });

    expect(drawer().querySelectorAll('.yard-gap')).toHaveLength(1);
  });

  it('should show a field error that has no field in the form as a general error', async () => {
    await openDrawer();
    await click('Preview', drawer());
    await reply(
      'POST',
      dryRunUrl,
      {
        code: 'validation_error',
        message: 'The request is not valid.',
        field_errors: [{ field: 'body', message: 'Send a JSON object.' }],
      },
      422,
    );

    expect(text(drawer())).toContain('The preview failed: The request is not valid.');
    expect(text(drawer())).toContain('Send a JSON object.');
    expect(button('Apply', drawer()).disabled).toBe(true);
  });

  it('should say in plain words that the backend does not answer a preview', async () => {
    await openDrawer();
    await click('Preview', drawer());
    await reply('POST', dryRunUrl, null, 502);
    expect(text(drawer())).toContain(
      'The preview failed: The backend does not answer. Try again later.',
    );
    expect(text(drawer())).not.toContain('HTTP status');
  });

  it('should treat a preview without a schedule version as a failed preview', async () => {
    await openDrawer();
    await click('Preview', drawer());
    await reply('POST', dryRunUrl, preview, 200, null);

    expect(text(drawer())).toContain(
      'The preview failed: The preview came without a schedule version. Preview again.',
    );
    expect(drawer().querySelectorAll('.stat')).toHaveLength(0);
    expect(button('Apply', drawer()).disabled).toBe(true);
  });

  it('should clear the preview when the schedule version changes', async () => {
    await openDrawer();
    version.set('a-0');
    await settle();
    await reply('GET', minimumUrl, { minimum_interval_s: 140 });
    await previewWith(preview);
    expect(button('Apply', drawer()).disabled).toBe(false);

    version.set('a-1');
    await settle();
    await reply('GET', minimumUrl, { minimum_interval_s: 140 }, 200, 'a-1');
    await reply('GET', servicesUrl, oldServices, 200, 'a-1');

    expect(text(drawer())).toContain('Press Preview to generate a schedule');
    expect(text(drawer().querySelector('[role="status"]'))).toBe(
      'The schedule changed, so the preview is cleared. Press Preview again before you apply.',
    );
    expect(button('Apply', drawer()).disabled).toBe(true);

    await type('end-time', '17:00:00');
    expect(text(drawer())).not.toContain('The schedule changed');
  });

  it('should show a field error from the backend under its field', async () => {
    await openDrawer();
    await type('end-time', '07:00:00');
    await click('Preview', drawer());
    await reply(
      'POST',
      dryRunUrl,
      {
        code: 'validation_error',
        message: 'The end time must be after the start time.',
        field_errors: [{ field: 'end_s', message: 'The end time must be after the start time.' }],
      },
      422,
    );

    expect(text(drawer())).toContain('The end time must be after the start time.');
    expect(button('Apply', drawer()).disabled).toBe(true);
  });

  it('should list a conflict of the preview, mark its bars, and disable Apply', async () => {
    await openDrawer();
    await previewWith({ ...preview, conflicts: [occupancy] });

    expect(text(drawer())).toContain(`Occupancy conflict: ${occupancy.message}`);
    expect(text(drawer())).toContain('The result has a conflict, so you cannot apply it.');
    expect(drawer().querySelectorAll('.bar.conflict')).toHaveLength(2);
    expect(button('Apply', drawer()).disabled).toBe(true);
  });

  it('should keep Apply enabled for a preview with only a warning', async () => {
    await openDrawer();
    await previewWith({
      ...preview,
      conflicts: [{ ...occupancy, kind: 'yard_return', level: 'warning' }],
    });

    expect(text(drawer())).not.toContain('you cannot apply it');
    expect(drawer().querySelectorAll('.bar.conflict.warning')).toHaveLength(2);
    expect(button('Apply', drawer()).disabled).toBe(false);
  });

  it('should show the counts in the replace dialog and change nothing on Cancel', async () => {
    await openDrawer();
    await previewWith(preview);
    await click('Apply', drawer());

    const replace = await dialog();
    expect(text(replace)).toContain('Replace the whole schedule?');
    expect(text(replace)).toContain('Removes 1 existing service.');
    expect(text(replace)).toContain('Adds 3 generated services for 1 vehicle.');
    await click('Cancel', replace);

    httpTesting.expectNone((request) => request.url === generationsUrl);
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(button('Apply', drawer()).disabled).toBe(false);
  });

  it('should show a failed apply in the dialog and keep the drawer open', async () => {
    await openDrawer();
    await previewWith(preview);
    await click('Apply', drawer());
    const replace = await dialog();
    await click('Replace schedule', replace);
    await reply(
      'POST',
      generationsUrl,
      {
        code: 'schedule_changed',
        message: 'The schedule or a traversal time changed after the preview. Preview again.',
        field_errors: [],
      },
      409,
    );

    expect(text(replace)).toContain('The apply failed: The schedule or a traversal time changed');
    expect(button('Replace schedule', replace).disabled).toBe(true);
    await click('Cancel', replace);
    expect(drawer()).not.toBeNull();
    expect(button('Apply', drawer()).disabled).toBe(true);
  });

  it('should apply, close the drawer, and show the new schedule after the schedule event', async () => {
    await openDrawer();
    await previewWith(preview);
    await click('Apply', drawer());
    await click('Replace schedule', await dialog());
    const request = await reply(
      'POST',
      generationsUrl,
      generated.map((service, index) => ({ ...service, service_id: 201 + index })),
      201,
    );

    expect(request.request.body).toEqual({
      interval_s: 300,
      start_s: 28800,
      end_s: 64800,
      schedule_version: 'a-0',
    });
    expect(drawer()).toBeNull();
    expect(text(element.querySelector('tbody'))).toContain('V9');

    version.set('a-1');
    await settle();
    await reply(
      'GET',
      servicesUrl,
      generated.map((service, index) => ({ ...service, service_id: 201 + index })),
      200,
      'a-1',
    );
    const rows = text(element.querySelector('tbody'));
    expect(rows).toContain('V1 · 3 services');
    expect(rows).not.toContain('V9');
  });

  it('should close on Escape only while the inputs keep their start values', async () => {
    await openDrawer();
    const pressEscape = () => {
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      Object.defineProperty(escape, 'keyCode', { value: 27 });
      drawer().dispatchEvent(escape);
    };
    await type('interval-minutes', '6');
    pressEscape();
    await settle();
    expect(drawer()).not.toBeNull();

    await type('interval-minutes', '5');
    pressEscape();
    await settle();
    expect(drawer()).toBeNull();
  });
});

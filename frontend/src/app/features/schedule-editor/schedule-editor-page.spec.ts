import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { ApplicationInitStatus, signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { leaveGuard } from '../../shared/leave-guard/leave-guard';
import { scheduleEditorRoutes } from './schedule-editor.routes';
import { apiBaseUrl } from '../../core/api-base-url';
import { provideGeneratedClient } from '../../data-access/generated-client';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import {
  ConflictsGateway,
  type VersionedConflicts,
} from '../../data-access/gateways/conflicts-gateway';
import { ScheduleEditorPage, searchUrlDelayMs } from './schedule-editor-page';
import { type Service } from './schedule-editor-store';

const servicesUrl = `${apiBaseUrl}/services`;
const blocksUrl = `${apiBaseUrl}/blocks`;

function timed(serviceId: number, vehicleId: string, startS: number, nodeIds: string[]): Service {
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

const services = [
  timed(103, 'V1', 30000, ['Y', 'B1', 'P1A', 'B3', 'B5', 'P2A']),
  timed(201, 'V2', 28980, ['Y', 'B2', 'P1B']),
  timed(101, 'V1', 28800, ['Y', 'B1', 'P1A']),
];
const continuity = {
  kind: 'continuity' as const,
  message:
    'Service 101 of V1 ends at P1A at 08:01:30, but the next service, service 103, starts at Y at 08:20:00.',
  service_ids: [101, 103],
  vehicle_ids: ['V1'],
  node_ids: ['P1A', 'Y'],
  start_s: 28890,
  end_s: 30000,
  block_ids: [],
  level: 'error' as const,
};
const yardReturn = {
  kind: 'yard_return' as const,
  message: 'V1 ends the day at P1A at 08:01:30, not in the yard. Add a service back to the yard.',
  service_ids: [101],
  vehicle_ids: ['V1'],
  node_ids: ['P1A'],
  start_s: 28890,
  end_s: 28890,
  block_ids: [],
  level: 'warning' as const,
};
const conflictError = {
  code: 'new_conflict',
  message: 'The change adds a new conflict.',
  field_errors: [],
};

describe('ScheduleEditorPage', () => {
  let fixture: ComponentFixture<ScheduleEditorPage>;
  let element: HTMLElement;
  let httpTesting: HttpTestingController;
  let version: WritableSignal<string | undefined>;
  let connections: WritableSignal<number>;
  let conflictAnswer: VersionedConflicts;

  beforeEach(async () => {
    conflictAnswer = { conflicts: [], version: null };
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
        { provide: ConflictsGateway, useValue: { list: () => Promise.resolve(conflictAnswer) } },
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
  ): Promise<TestRequest> {
    const request = await vi.waitFor(() =>
      httpTesting.expectOne((candidate) => candidate.method === method && candidate.url === url),
    );
    request.flush(body, { status, statusText: status < 300 ? 'OK' : 'Error' });
    await settle();
    return request;
  }

  async function load(list: Service[] = services) {
    await reply('GET', blocksUrl, [
      { block_id: 'B1', traversal_time_s: 30 },
      { block_id: 'B2', traversal_time_s: 30 },
    ]);
    await reply('GET', servicesUrl, list);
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
    return element.querySelector('app-service-drawer') as HTMLElement;
  }

  function rows(): string[] {
    return Array.from(element.querySelectorAll<HTMLTableRowElement>('.card tbody tr')).map((row) =>
      Array.from(row.cells).map(text).join(' '),
    );
  }

  function headers(): string[] {
    return Array.from(element.querySelectorAll('.card th')).map(text);
  }

  async function nextNodeOptions(): Promise<HTMLElement[]> {
    const trigger = drawer().querySelector('mat-select .mat-mdc-select-trigger') as HTMLElement;
    trigger.click();
    fixture.detectChanges();
    await settle();
    return Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
  }

  async function addNode(nodeId: string) {
    const option = (await nextNodeOptions()).find((candidate) => text(candidate) === nodeId);
    if (!option) {
      throw new Error(`No next node ${nodeId}`);
    }
    option.click();
    fixture.detectChanges();
    await settle();
  }

  async function closeOptions() {
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    Object.defineProperty(escape, 'keyCode', { value: 27 });
    document.querySelector('.mat-mdc-select-panel')?.dispatchEvent(escape);
    await settle();
  }

  function deleteDialog(): Promise<HTMLElement> {
    return vi.waitFor(() => {
      const found = document.querySelector('mat-dialog-container');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
  }

  function pressEscape(target: Element) {
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    Object.defineProperty(escape, 'keyCode', { value: 27 });
    target.dispatchEvent(escape);
  }

  async function typeStartTime(value: string) {
    const field = drawer().querySelector('#start-time') as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await settle();
  }

  async function typeVehicle(value: string) {
    const field = drawer().querySelector('#vehicle') as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await settle();
  }

  async function dryRun(body: object, status = 200) {
    return reply('POST', `${servicesUrl}/dry-run`, body, status);
  }

  it('01 should show the services grouped by vehicle and sorted by start time', async () => {
    expect(element.querySelectorAll('tr.placeholder')).toHaveLength(5);
    await load();
    expect(headers()).toEqual(['Service', 'Vehicle', 'Path (stops)', 'Start', 'End', 'Actions']);
    expect(rows()).toEqual([
      'V1 · 2 services',
      '101 V1 Y → P1A 1 block 08:00:00 08:01:30 ✎ 🗑',
      '103 V1 Y → P1A → P2A 3 blocks 08:20:00 08:23:30 ✎ 🗑',
      'V2 · 1 service',
      '201 V2 Y → P1B 1 block 08:03:00 08:04:30 ✎ 🗑',
    ]);
  });

  it('01 should read the services again on a new version and keep the list during the read', async () => {
    await load();
    version.set('a-1');
    await settle();
    expect(element.querySelectorAll('tr.placeholder')).toHaveLength(0);
    expect(rows()).toHaveLength(5);
    await reply('GET', servicesUrl, services.slice(1));
    expect(rows()).toEqual([
      'V1 · 1 service',
      '101 V1 Y → P1A 1 block 08:00:00 08:01:30 ✎ 🗑',
      'V2 · 1 service',
      '201 V2 Y → P1B 1 block 08:03:00 08:04:30 ✎ 🗑',
    ]);
  });

  it('01 should keep the values in the open drawer on a new version', async () => {
    await load();
    await click('+ New service');
    const store = fixture.componentInstance.store;
    store.vehicleText.set('7');
    store.addNode('Y');
    version.set('a-1');
    await settle();
    await reply('GET', servicesUrl, services);
    expect(drawer()).not.toBeNull();
    expect([store.vehicleText(), store.path().map((step) => step.nodeId)]).toEqual(['7', ['Y']]);
  });

  it('01 should mark each service of a conflict in the schedule', async () => {
    conflictAnswer = { conflicts: [continuity], version: null };
    await load();
    expect(text(element.querySelector('.conflict-note'))).toBe(
      '1 conflict in the schedule. A red mark shows each service of a conflict.',
    );
    expect(
      Array.from(element.querySelectorAll('tr.service')).map((row) => [
        text(row.querySelector('td')),
        row.querySelector('.conflict-mark')?.getAttribute('aria-label') ?? null,
      ]),
    ).toEqual([
      ['101 !', 'has a conflict'],
      ['103 !', 'has a conflict'],
      ['201', null],
    ]);
  });

  it('01 should mark a service of a warning in yellow and let an error win', async () => {
    conflictAnswer = {
      conflicts: [yardReturn, { ...yardReturn, service_ids: [103] }, continuity],
      version: null,
    };
    await load();
    const note = element.querySelector('.conflict-note');
    expect([note?.classList.contains('warning'), text(note)]).toEqual([
      false,
      '1 conflict and 2 warnings in the schedule. A red mark shows each service of a conflict. A yellow mark shows each service of a warning.',
    ]);
    expect(
      Array.from(element.querySelectorAll('tr.service .conflict-mark')).map((mark) => [
        mark.classList.contains('warning'),
        mark.getAttribute('aria-label'),
      ]),
    ).toEqual([
      [false, 'has a conflict'],
      [false, 'has a conflict'],
    ]);
  });

  it('01 should show only warnings in the yellow style', async () => {
    conflictAnswer = { conflicts: [yardReturn], version: null };
    await load();
    const note = element.querySelector('.conflict-note');
    expect([note?.classList.contains('warning'), text(note)]).toEqual([
      true,
      '1 warning in the schedule. A yellow mark shows each service of a warning.',
    ]);
    expect(
      Array.from(element.querySelectorAll('tr.service')).map((row) => [
        text(row.querySelector('td')),
        row.querySelector('.conflict-mark.warning')?.getAttribute('aria-label') ?? null,
      ]),
    ).toEqual([
      ['101 !', 'has a warning'],
      ['103', null],
      ['201', null],
    ]);
  });

  it('02 should show the empty state with a New service button', async () => {
    await load([]);
    expect(text(element.querySelector('.empty'))).toContain('No services yet.');
    expect(element.querySelectorAll('.empty button')).toHaveLength(1);
  });

  it('02 should show the load error and load again on Try again', async () => {
    await reply('GET', blocksUrl, []);
    await reply('GET', servicesUrl, null, 500);
    expect(text(element.querySelector('[role="alert"]'))).toContain('The services cannot load.');
    await click('Try again');
    await reply('GET', servicesUrl, services);
    expect(element.querySelectorAll('tbody tr')).toHaveLength(5);
  });

  it('03 should open a new service, offer only valid next nodes, and check it', async () => {
    await load();
    await click('+ New service');
    expect(text(drawer().querySelector('h2'))).toBe('New service');
    expect(element.querySelector('mat-drawer')?.classList).toContain('mat-drawer-over');
    expect(headers()).toEqual(['Service', 'Vehicle', 'Path (stops)', 'Start', 'End', 'Actions']);
    expect(text(element.querySelector('tr.group'))).toBe('V1 · 2 services');
    expect((drawer().querySelector('#vehicle') as HTMLInputElement).value).toBe('3');
    expect(text(drawer())).toContain(
      'Vehicle: V3 is the next free number. Pick V1 or V2 to reuse a vehicle, or type another number.',
    );

    expect(await nextNodeOptions()).toHaveLength(7);
    await closeOptions();
    await addNode('Y');
    expect((await nextNodeOptions()).map(text)).toEqual(['B1', 'B2']);
    await closeOptions();
    await addNode('B1');
    await addNode('P1A');
    await typeStartTime('08:10:15');
    expect(text(drawer())).toContain('block · 30 s');

    const request = await dryRun({
      service: { ...timed(0, 'V3', 29415, ['Y', 'B1', 'P1A']), service_id: null },
      conflicts: [],
    });
    expect(request.request.body).toEqual({
      replaces: null,
      service: {
        vehicle_id: 'V3',
        start_s: 29415,
        path: [{ node_id: 'Y' }, { node_id: 'B1' }, { node_id: 'P1A', stop_time_s: 60 }],
      },
    });
    fixture.detectChanges();
    expect(text(drawer())).toContain('dep 08:10:15');
    expect(
      Array.from(drawer().querySelectorAll('tbody tr')).map((row) =>
        Array.from(row.querySelectorAll('td')).map(text).join(' | '),
      ),
    ).toEqual([
      '1 | Y | yard | dep 08:10:15',
      '2 | B1 | block · 30 s | 08:10:15 – 08:10:45',
      '3 | P1A | s | 08:10:45 – 08:11:45',
    ]);
    expect(text(drawer())).toContain('✓ No new conflicts · ends 08:11:45 at P1A');
    expect(button('Save', drawer()).disabled).toBe(false);

    await click('Save', drawer());
    await reply('POST', servicesUrl, timed(301, 'V3', 29415, ['Y', 'B1', 'P1A']), 201);
    await reply('GET', servicesUrl, services);
    expect(element.querySelector('app-service-drawer')).toBeNull();
  });

  it('03 should undo and reset the path with the buttons', async () => {
    await load();
    await click('+ New service');
    const pathNodes = () =>
      Array.from(drawer().querySelectorAll('.path-card tbody tr')).map((row) =>
        text(row.querySelector('.chip')),
      );
    const enabled = () =>
      ['Remove last', 'Undo', 'Reset'].map((name) => !button(name, drawer()).disabled);
    expect(enabled()).toEqual([false, false, false]);
    await addNode('Y');
    await addNode('B1');
    expect(enabled()).toEqual([true, true, true]);
    await click('Undo', drawer());
    expect(pathNodes()).toEqual(['Y']);
    await click('Remove last', drawer());
    expect(pathNodes()).toEqual([]);
    expect(enabled()).toEqual([false, true, false]);
    await click('Undo', drawer());
    await click('Reset', drawer());
    expect(pathNodes()).toEqual([]);
    expect(enabled()).toEqual([false, true, false]);
  });

  it('03 should reset an edited service to its saved path and its saved stop times', async () => {
    await load();
    await click('Edit service 103');
    const pathNodes = () => Array.from(drawer().querySelectorAll('.path-card .chip')).map(text);
    const stopTimes = () =>
      Array.from(drawer().querySelectorAll<HTMLInputElement>('.stop-time input')).map(
        (input) => input.value,
      );
    const savedNodes = ['Y', 'B1', 'P1A', 'B3', 'B5', 'P2A'];
    expect(button('Reset', drawer()).disabled).toBe(true);
    await click('Remove last', drawer());
    const stopTime = drawer().querySelector('.stop-time input') as HTMLInputElement;
    stopTime.value = '95';
    stopTime.dispatchEvent(new Event('input'));
    await settle();
    expect(pathNodes()).toEqual(['Y', 'B1', 'P1A', 'B3', 'B5']);
    expect(stopTimes()).toEqual(['95']);
    await click('Reset', drawer());
    expect(pathNodes()).toEqual(savedNodes);
    expect(stopTimes()).toEqual(['60', '60']);
    expect(button('Reset', drawer()).disabled).toBe(true);
    await dryRun({ service: services[0], conflicts: [] });
  });

  it('03 should enable Reset after a stop time edit and disable it after Reset', async () => {
    await load();
    await click('Edit service 101');
    await dryRun({ service: services[2], conflicts: [] });
    expect(button('Reset', drawer()).disabled).toBe(true);
    const stopTime = drawer().querySelector('.stop-time input') as HTMLInputElement;
    stopTime.value = '75';
    stopTime.dispatchEvent(new Event('input'));
    await settle();
    expect(button('Reset', drawer()).disabled).toBe(false);
    expect(button('Undo', drawer()).disabled).toBe(true);
    await click('Reset', drawer());
    expect(button('Reset', drawer()).disabled).toBe(true);
    expect((drawer().querySelector('.stop-time input') as HTMLInputElement).value).toBe('60');
  });

  it('03 should open a drawer 780 px wide over the list', async () => {
    await load();
    await click('+ New service');
    expect(getComputedStyle(element.querySelector('mat-drawer') as HTMLElement).width).toBe(
      '780px',
    );
  });

  it('03 should add a valid next node from a click on the map', async () => {
    await load();
    await click('+ New service');
    const mapNode = (name: string) =>
      drawer().querySelector(`app-track-map [aria-label="${name}"]`) as HTMLElement;
    const clickMap = async (name: string) => {
      (mapNode(name).querySelector('.box, .hit') as HTMLElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
      await settle();
    };
    expect(text(drawer().querySelector('.section'))).toContain('Path · 0 nodes');
    await clickMap('Yard Y');
    await clickMap('Platform P2A');
    await clickMap('Block B2');
    expect(text(drawer().querySelector('.section'))).toContain('Path · 2 nodes');
    expect(Array.from(drawer().querySelectorAll('.path-card .chip')).map(text)).toEqual([
      'Y',
      'B2',
    ]);
    expect(mapNode('Platform P1B').querySelector('.box')?.classList).toContain('clickable');
  });

  it('03 should add a focused map node on Enter and announce it', async () => {
    await load();
    await click('+ New service');
    const live = () => text(drawer().querySelector('.hidden-label[aria-live="polite"]'));
    expect(live()).toBe('');
    const yard = drawer().querySelector('app-track-map [aria-label="Yard Y"]') as HTMLElement;
    yard.focus();
    yard.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(Array.from(drawer().querySelectorAll('.path-card .chip')).map(text)).toEqual(['Y']);
    expect(live()).toBe('Added Y. The path has 1 node.');
    await addNode('B1');
    expect(live()).toBe('Added B1. The path has 2 nodes.');
    await click('Undo', drawer());
    expect(live()).toBe('');
  });

  it('03 should keep the drawer open on a click on the backdrop', async () => {
    await load();
    await click('+ New service');
    (element.querySelector('.mat-drawer-backdrop') as HTMLElement).click();
    await settle();
    expect(drawer()).not.toBeNull();
  });

  it('03 should close the drawer on Escape when the form has no change', async () => {
    await load();
    await click('+ New service');
    pressEscape(drawer());
    await settle();
    expect(element.querySelector('app-service-drawer')).toBeNull();
    await click('Edit service 101');
    pressEscape(drawer());
    await settle();
    expect(element.querySelector('app-service-drawer')).toBeNull();
  });

  it('03 should keep the drawer and its values on Escape after a change', async () => {
    await load();
    await click('Edit service 101');
    await typeVehicle('7');
    pressEscape(drawer());
    await settle();
    expect((drawer().querySelector('#vehicle') as HTMLInputElement).value).toBe('7');
    await typeVehicle('1');
    await typeStartTime('09:00:00');
    pressEscape(drawer());
    await settle();
    expect((drawer().querySelector('#start-time') as HTMLInputElement).value).toBe('09:00:00');
    await click('Cancel', drawer());
    await click('+ New service');
    await addNode('Y');
    pressEscape(drawer());
    await settle();
    expect(Array.from(drawer().querySelectorAll('.path-card .chip')).map(text)).toEqual(['Y']);
  });

  it('03 should guard a route change and a reload only while the drawer has a change', async () => {
    await load();
    expect(scheduleEditorRoutes[0].canDeactivate).toEqual([leaveGuard]);
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await click('+ New service');
    expect(fixture.componentInstance.unsavedCount()).toBe(0);
    expect(unload()).toBe(false);
    await addNode('Y');
    expect(fixture.componentInstance.unsavedCount()).toBe(1);
    expect(unload()).toBe(true);
    await click('Cancel', drawer());
    expect(fixture.componentInstance.unsavedCount()).toBe(0);
    expect(unload()).toBe(false);
  });

  it('03 should close only the select panel on Escape, with or without a change', async () => {
    await load();
    await click('+ New service');
    for (const change of [false, true]) {
      if (change) {
        await addNode('Y');
      }
      await nextNodeOptions();
      const select = drawer().querySelector('mat-select') as HTMLElement;
      select.focus();
      pressEscape(select);
      await settle();
      expect(drawer()).not.toBeNull();
      expect(document.querySelector('.mat-mdc-select-panel')).toBeNull();
    }
  });

  it('03 should close only the time picker on Escape, with or without a change', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    await load();
    await click('+ New service');
    for (const change of [false, true]) {
      if (change) {
        await typeStartTime('08:00:00');
      }
      await click('Open timepicker options', drawer());
      const field = drawer().querySelector('#start-time') as HTMLInputElement;
      field.focus();
      expect(document.querySelector('.mat-timepicker-panel')).not.toBeNull();
      pressEscape(field);
      await settle();
      expect(drawer()).not.toBeNull();
      expect(document.querySelector('.mat-timepicker-panel')).toBeNull();
    }
  });

  it('02 should show one failure box and no add action while the services cannot load', async () => {
    await reply('GET', blocksUrl, null, 502);
    await reply('GET', servicesUrl, null, 502);
    expect([...element.querySelectorAll('[role="alert"]')].map(text)).toEqual([
      expect.stringContaining('The services cannot load.'),
    ]);
    expect(button('+ New service').disabled).toBe(true);
    expect(button('Generate schedule').disabled).toBe(true);
  });

  it('03 should hide the service ID hint while it edits a service', async () => {
    await load();
    await click('Edit service 101');
    expect(text(drawer())).not.toContain('The system assigns the service ID.');
    expect(text(drawer())).not.toContain('next free number');
  });

  it('03 should show an error when the traversal times cannot load', async () => {
    await reply('GET', blocksUrl, null, 500);
    await reply('GET', servicesUrl, services);
    expect(text(element.querySelector('[role="alert"]'))).toContain(
      'The traversal times cannot load.',
    );
    await click('Try again', element.querySelector('[role="alert"]') as Element);
    await reply('GET', blocksUrl, [{ block_id: 'B1', traversal_time_s: 30 }]);
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('03 should load the traversal times again by itself when the schedule events connect again', async () => {
    await reply('GET', blocksUrl, null, 502);
    await reply('GET', servicesUrl, services);
    expect(text(element.querySelector('[role="alert"]'))).toContain(
      'The traversal times cannot load.',
    );
    connections.set(1);
    await reply('GET', blocksUrl, [{ block_id: 'B1', traversal_time_s: 30 }]);
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('03 should not open the edit form on Enter on a row action', async () => {
    await load();
    for (const name of ['Edit service 101', 'Delete service 101']) {
      button(name).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
    }
    expect(element.querySelector('app-service-drawer')).toBeNull();
  });

  it('03 should show a field error for a vehicle or a start time out of range', async () => {
    await load();
    await click('+ New service');
    await addNode('Y');
    await addNode('B1');
    await typeStartTime('08:00:00');
    await dryRun({ service: null, conflicts: [] });
    for (const vehicle of ['0', '007', '1234567890']) {
      await typeVehicle(vehicle);
      expect(text(drawer())).toContain(
        'Enter a vehicle number from 1 to 999999999, with no leading zero.',
      );
    }
    await typeVehicle('3');
    expect(text(drawer())).not.toContain('Enter a vehicle number');
    await typeStartTime('24:00:00');
    expect(text(drawer())).toContain('Enter a time from 00:00:00 to 23:59:59, such as 08:05:30.');
    await new Promise((resolve) => setTimeout(resolve, 500));
    httpTesting.expectNone(`${servicesUrl}/dry-run`);
  });

  it('04 should show the spinner while the dry run waits', async () => {
    await load();
    button('Edit service 101').click();
    fixture.detectChanges();
    expect(text(drawer().querySelector('h2'))).toBe('Edit service 101');
    expect(text(drawer())).toContain('Checking…');
    expect(button('Save', drawer()).disabled).toBe(true);
    expect(element.querySelector('tr.selected')?.textContent).toContain('101');
    await dryRun({ service: services[2], conflicts: [] });
  });

  it('05 should show a new conflict and block Save', async () => {
    await load();
    await click('Edit service 101');
    await typeStartTime('08:05:00');
    const request = await dryRun({
      service: timed(101, 'V1', 29100, ['Y', 'B1', 'P1A']),
      conflicts: [continuity],
    });
    expect(request.request.body.replaces).toBe(101);
    fixture.detectChanges();
    expect(text(drawer())).toContain(`Continuity conflict: ${continuity.message}`);
    expect(drawer().querySelectorAll('td.changed').length).toBeGreaterThan(0);
    expect(button('Save', drawer()).disabled).toBe(true);
  });

  it('05 should show the error response of a 409 after Save', async () => {
    await load();
    await click('Edit service 101');
    await dryRun({ service: services[2], conflicts: [] });
    fixture.detectChanges();
    await click('Save', drawer());
    const controls = Array.from(
      drawer().querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        'input:not([readonly]), button',
      ),
    );
    expect(controls.filter((control) => !control.disabled)).toEqual([]);
    expect(drawer().querySelector('mat-select')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Edit service 103').disabled).toBe(true);
    expect(button('Delete service 103').disabled).toBe(true);
    expect(button('+ New service').disabled).toBe(true);
    element.querySelectorAll<HTMLElement>('tr.service')[1].click();
    pressEscape(drawer());
    await settle();
    expect(text(drawer().querySelector('h2'))).toBe('Edit service 101');
    await reply('PUT', `${servicesUrl}/101`, conflictError, 409);
    fixture.detectChanges();
    expect(text(drawer())).toContain(`The save failed: ${conflictError.message}`);
    expect(button('Edit service 103').disabled).toBe(false);
    await reply('GET', servicesUrl, services);
    expect(button('Save', drawer()).disabled).toBe(true);
    await dryRun({ service: services[2], conflicts: [continuity] });
    expect(button('Save', drawer()).disabled).toBe(true);
  });

  it('05 should block Save after an edit until the new dry run answers', async () => {
    await load();
    await click('Edit service 101');
    await dryRun({ service: services[2], conflicts: [] });
    expect(button('Save', drawer()).disabled).toBe(false);
    await typeStartTime('08:00:30');
    expect(button('Save', drawer()).disabled).toBe(true);
    await dryRun({ service: timed(101, 'V1', 28830, ['Y', 'B1', 'P1A']), conflicts: [] });
    expect(button('Save', drawer()).disabled).toBe(false);
  });

  it('05 should list a new warning in yellow and keep Save enabled', async () => {
    await load();
    await click('Edit service 101');
    await dryRun({ service: services[2], conflicts: [yardReturn] });
    const row = drawer().querySelector('app-conflict-list .failure');
    expect(row?.classList).toContain('warning');
    expect(row?.getAttribute('role')).toBe('status');
    expect(row?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `⚠ Yard return warning: ${yardReturn.message}`,
    );
    expect(text(drawer())).toContain(
      '✓ No blocking conflicts · You can save · ends 08:01:30 at P1A',
    );
    expect(button('Save', drawer()).disabled).toBe(false);
  });

  it('06 should allow a delete that adds only a warning', async () => {
    await load();
    await click('Delete service 101');
    const dialog = await deleteDialog();
    await dryRun({ service: null, conflicts: [yardReturn] });
    fixture.detectChanges();
    expect(dialog.querySelector('app-conflict-list .failure.warning')).not.toBeNull();
    expect(text(dialog)).not.toContain('Change or delete the other services');
    expect(button('Delete', dialog).disabled).toBe(false);
    await click('Cancel', dialog);
  });

  it('06 should block a delete that causes a new conflict', async () => {
    await load();
    await click('Delete service 101');
    const dialog = await deleteDialog();
    expect(text(dialog.querySelector('h2'))).toBe('Delete service 101?');
    const request = await dryRun({ service: null, conflicts: [continuity] });
    expect(request.request.body).toEqual({ replaces: 101 });
    fixture.detectChanges();
    expect(text(dialog)).toContain(`Continuity conflict: ${continuity.message}`);
    expect(button('Delete', dialog).disabled).toBe(true);
    await click('Cancel', dialog);
  });

  it('06 should delete a service without a new conflict', async () => {
    await load();
    await click('Delete service 101');
    const dialog = await deleteDialog();
    await dryRun({ service: null, conflicts: [] });
    fixture.detectChanges();
    expect(button('Delete', dialog).disabled).toBe(false);
    await click('Delete', dialog);
    await reply('DELETE', `${servicesUrl}/101`, null, 204);
    await reply('GET', servicesUrl, services.slice(0, 2));
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  });

  it('06 should keep the dialog open while a delete runs and show its failure', async () => {
    await load();
    await click('Delete service 101');
    const dialog = await deleteDialog();
    await dryRun({ service: null, conflicts: [] });
    await click('Delete', dialog);
    expect(button('Cancel', dialog).disabled).toBe(true);
    pressEscape(dialog);
    await settle();
    expect(document.querySelector('mat-dialog-container')).not.toBeNull();
    await reply('DELETE', `${servicesUrl}/101`, conflictError, 409);
    expect(text(dialog)).toContain(`The delete failed: ${conflictError.message}`);
    expect(button('Cancel', dialog).disabled).toBe(false);
    await reply('GET', servicesUrl, services);
    await dryRun({ service: null, conflicts: [continuity] });
    await click('Cancel', dialog);
  });

  it('06 should close the drawer when its service is deleted', async () => {
    await load();
    await click('Edit service 101');
    await dryRun({ service: services[2], conflicts: [] });
    await click('Delete service 101');
    const dialog = await deleteDialog();
    await dryRun({ service: null, conflicts: [] });
    await click('Delete', dialog);
    await reply('DELETE', `${servicesUrl}/101`, null, 204);
    await reply('GET', servicesUrl, services.slice(0, 2));
    await vi.waitFor(() => expect(element.querySelector('app-service-drawer')).toBeNull());
  });

  async function typeFilter(id: string, value: string) {
    const field = element.querySelector(`#${id}`) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    if (id === 'filter-search') {
      await new Promise((resolve) => setTimeout(resolve, searchUrlDelayMs));
    }
    await settle();
  }

  function filterValue(id: string): string {
    return (element.querySelector(`#${id}`) as HTMLInputElement).value;
  }

  function chips(): string[] {
    return Array.from(element.querySelectorAll('mat-chip-option')).map(
      (chip) =>
        `${text(chip)}${chip.querySelector('[role="option"]')?.getAttribute('aria-selected') === 'true' ? ' on' : ''}`,
    );
  }

  async function toggleChip(vehicleId: string) {
    const chip = Array.from(element.querySelectorAll('mat-chip-option')).find((candidate) =>
      text(candidate).startsWith(vehicleId),
    );
    (chip?.querySelector('[role="option"]') as HTMLElement).click();
    fixture.detectChanges();
    await settle();
  }

  function count(): string {
    return text(element.querySelector('.count [role="status"]'));
  }

  function url(): string {
    return TestBed.inject(Router).url;
  }

  it('07 should show the vehicle chips and the count with no filter', async () => {
    await load();
    expect(chips()).toEqual(['V1 2', 'V2 1']);
    expect(count()).toBe('Showing 3 of 3 services');
    expect(() => button('Clear filters')).toThrow();
    expect(filterValue('filter-search')).toBe('');
    expect(element.querySelector<HTMLInputElement>('#filter-search')?.tabIndex).toBe(0);
  });

  it('07 should filter by a service ID prefix and a node and write the URL', async () => {
    await load();
    await typeFilter('filter-search', '10');
    expect(rows()).toEqual([
      'V1 · 2 of 2 services',
      '101 V1 Y → P1A 1 block 08:00:00 08:01:30 ✎ 🗑',
      '103 V1 Y → P1A → P2A 3 blocks 08:20:00 08:23:30 ✎ 🗑',
    ]);
    await typeFilter('filter-search', '#10 p2a');
    expect(rows()).toEqual([
      'V1 · 1 of 2 services',
      '103 V1 Y → P1A → P2A 3 blocks 08:20:00 08:23:30 ✎ 🗑',
    ]);
    expect(count()).toBe('Showing 1 of 3 services');
    expect(url()).toBe('/?q=%2310%20p2a');
  });

  it('07 should filter by vehicle chips and a time range', async () => {
    await load();
    await toggleChip('V1');
    expect(chips()).toEqual(['V1 2 on', 'V2 1']);
    await typeFilter('filter-from', '08:10');
    await typeFilter('filter-to', '08:30');
    expect(rows()).toEqual([
      'V1 · 1 of 2 services',
      '103 V1 Y → P1A → P2A 3 blocks 08:20:00 08:23:30 ✎ 🗑',
    ]);
    expect(url()).toBe('/?vehicle=V1&from=08:10&to=08:30');
    await toggleChip('V2');
    await typeFilter('filter-from', '08:03');
    expect(rows()).toEqual([
      'V1 · 1 of 2 services',
      '103 V1 Y → P1A → P2A 3 blocks 08:20:00 08:23:30 ✎ 🗑',
      'V2 · 1 of 1 service',
      '201 V2 Y → P1B 1 block 08:03:00 08:04:30 ✎ 🗑',
    ]);
    await click('Clear filters');
    expect(rows()).toHaveLength(5);
    expect(url()).toBe('/');
    expect([filterValue('filter-from'), filterValue('filter-to')]).toEqual(['', '']);
  });

  it('07 should show a field error when From is after To', async () => {
    await load();
    await typeFilter('filter-from', '08:30');
    await typeFilter('filter-to', '08:10');
    expect(Array.from(element.querySelectorAll('mat-error')).map(text)).toEqual([
      'From must not be after To.',
      'From must not be after To.',
    ]);
    expect(
      ['filter-from', 'filter-to'].map((id) =>
        element.querySelector(`#${id}`)?.getAttribute('aria-invalid'),
      ),
    ).toEqual(['true', 'true']);
    expect(text(element.querySelector('.empty'))).toContain(
      'From is after To. Set From at or before To.',
    );
    await typeFilter('filter-to', '08:30');
    expect(element.querySelectorAll('mat-error')).toHaveLength(0);
  });

  it('07 should ignore a vehicle in the URL that has no service', async () => {
    await load();
    await TestBed.inject(Router).navigateByUrl('/?vehicle=V99');
    await settle();
    expect(chips()).toEqual(['V1 2', 'V2 1']);
    expect(count()).toBe('Showing 3 of 3 services');
    expect(() => button('Clear filters')).toThrow();
    await toggleChip('V1');
    expect(url()).toBe('/?vehicle=V1');
  });

  it('07 should cap the search text', async () => {
    await load();
    expect(element.querySelector('#filter-search')?.getAttribute('maxlength')).toBe('100');
  });

  it('07 should follow a new URL query on the same route', async () => {
    await load();
    await typeFilter('filter-search', '10');
    await TestBed.inject(Router).navigateByUrl('/?vehicle=V2');
    await settle();
    expect(filterValue('filter-search')).toBe('');
    expect(chips()).toEqual(['V1 2', 'V2 1 on']);
    expect(count()).toBe('Showing 1 of 3 services');
    await TestBed.inject(Router).navigateByUrl('/');
    await settle();
    expect(chips()).toEqual(['V1 2', 'V2 1']);
    expect(count()).toBe('Showing 3 of 3 services');
  });

  it('07 should write the search to the URL after a pause and the chips at once', async () => {
    await load();
    vi.useFakeTimers();
    try {
      const field = element.querySelector('#filter-search') as HTMLInputElement;
      for (const value of ['1', '10']) {
        field.value = value;
        field.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(searchUrlDelayMs - 1);
      }
      expect(url()).toBe('/');
      expect(count()).toBe('Showing 2 of 3 services');
      await vi.advanceTimersByTimeAsync(1);
      expect(url()).toBe('/?q=10');
      field.value = '101';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      const chip = Array.from(element.querySelectorAll('mat-chip-option')).find((candidate) =>
        text(candidate).startsWith('V1'),
      );
      (chip?.querySelector('[role="option"]') as HTMLElement).click();
      await vi.advanceTimersByTimeAsync(0);
      expect(url()).toBe('/?q=101&vehicle=V1');
      await vi.advanceTimersByTimeAsync(searchUrlDelayMs);
      expect(url()).toBe('/?q=101&vehicle=V1');
      await TestBed.inject(Router).navigateByUrl('/?q=Y');
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(filterValue('filter-search')).toBe('Y');
    } finally {
      vi.useRealTimers();
    }
  });

  it('07 should keep a trailing space in the search field while the URL drops it', async () => {
    await load();
    await typeFilter('filter-search', '10 ');
    expect(url()).toBe('/?q=10');
    expect(filterValue('filter-search')).toBe('10 ');
  });

  it('should open the edit drawer of the service in the edit query and drop the query', async () => {
    await load();
    fixture.destroy();
    await TestBed.inject(Router).navigateByUrl('/?q=101&edit=101');
    fixture = TestBed.createComponent(ScheduleEditorPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await load();
    await reply('GET', `${servicesUrl}/101`, services[2]);
    expect(text(drawer()?.querySelector('h2') ?? null)).toBe('Edit service 101');
    expect(rows()).toEqual([
      'V1 · 1 of 2 services',
      '101 V1 Y → P1A 1 block 08:00:00 08:01:30 ✎ 🗑',
    ]);
    await vi.waitFor(() => expect(url()).toBe('/?q=101'));
    await dryRun({ service: services[2], conflicts: [] });
  });

  it('should not open a drawer when the service in the edit query is gone', async () => {
    await load();
    fixture.destroy();
    await TestBed.inject(Router).navigateByUrl('/?edit=999');
    fixture = TestBed.createComponent(ScheduleEditorPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await load();
    await reply(
      'GET',
      `${servicesUrl}/999`,
      { code: 'not_found', message: 'No service 999.', field_errors: [] },
      404,
    );
    expect(drawer()).toBeNull();
    await vi.waitFor(() => expect(url()).toBe('/'));
  });

  it('07 should read the filter from the URL after a reload', async () => {
    await load();
    fixture.destroy();
    await TestBed.inject(Router).navigateByUrl('/?q=Y&vehicle=V1&from=08:00&to=08:10');
    fixture = TestBed.createComponent(ScheduleEditorPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await load();
    expect(filterValue('filter-search')).toBe('Y');
    expect([filterValue('filter-from'), filterValue('filter-to')]).toEqual(['08:00', '08:10']);
    expect(chips()).toEqual(['V1 2 on', 'V2 1']);
    expect(rows()).toEqual([
      'V1 · 1 of 2 services',
      '101 V1 Y → P1A 1 block 08:00:00 08:01:30 ✎ 🗑',
    ]);
    expect(count()).toBe('Showing 1 of 3 services');
  });

  it('07 should show the empty result and name an unknown word', async () => {
    await load();
    await typeFilter('filter-search', 'P3B');
    expect(element.querySelector('table')).toBeNull();
    expect(text(element.querySelector('.empty'))).toBe(
      'No service matches these filters. Search “P3B” finds no service. A service matches when its ID starts with the number, or its path holds the node or a platform of the station. Clear filters',
    );
    expect(count()).toBe('Showing 0 of 3 services');
    await typeFilter('filter-search', 'Y hello');
    expect(text(element.querySelector('.empty'))).toContain(
      'Search “Y hello” finds no service. “HELLO” is not a service ID, a vehicle, a node, or a station.',
    );
    await click('Clear filters', element.querySelector('.empty') as HTMLElement);
    expect(rows()).toHaveLength(5);
  });

  it('07 should name the other filters when the search alone finds a service', async () => {
    await load();
    await typeFilter('filter-search', 'P1A');
    await toggleChip('V2');
    expect(text(element.querySelector('.empty'))).toContain(
      'Search “P1A” finds 2 services, but the vehicle chips or the time range hide them.',
    );
  });

  it('07 should keep the filter on a schedule event and count the new list', async () => {
    await load();
    await typeFilter('filter-search', '10');
    version.set('a-1');
    await settle();
    await reply('GET', servicesUrl, [
      services[1],
      services[2],
      timed(104, 'V1', 31000, ['P2A', 'B6', 'B7', 'P3A']),
    ]);
    expect(filterValue('filter-search')).toBe('10');
    expect(rows()).toEqual([
      'V1 · 2 of 2 services',
      '101 V1 Y → P1A 1 block 08:00:00 08:01:30 ✎ 🗑',
      '104 V1 P2A → P3A 2 blocks 08:36:40 08:39:40 ✎ 🗑',
    ]);
    expect(count()).toBe('Showing 2 of 3 services');
  });

  it('07 should say when the filters hide a saved service', async () => {
    await load();
    await typeFilter('filter-search', 'V2');
    await click('Edit service 201');
    await typeVehicle('1');
    const moved = { ...services[1], vehicle_id: 'V1' };
    await dryRun({ service: moved, conflicts: [] });
    await click('Save', drawer());
    await reply('PUT', `${servicesUrl}/201`, moved);
    await reply('GET', servicesUrl, [services[0], moved, services[2]]);
    expect(text(element.querySelector('.notice'))).toBe(
      'Service 201 saved. The filters hide it.Clear filters',
    );
    expect(count()).toBe('Showing 0 of 3 services');
    await click('Clear filters', element.querySelector('.notice') as HTMLElement);
    expect(element.querySelector('.notice')).toBeNull();
    expect(text(element.querySelector('tr.group'))).toBe('V1 · 3 services');
  });

  it('03 should say that a new service is saved and drop the note on the next drawer', async () => {
    await load();
    await click('+ New service');
    await addNode('Y');
    await addNode('B1');
    await addNode('P1A');
    await typeStartTime('08:10:15');
    await dryRun({
      service: { ...timed(0, 'V3', 29415, ['Y', 'B1', 'P1A']), service_id: null },
      conflicts: [],
    });
    await click('Save', drawer());
    const created = timed(301, 'V3', 29415, ['Y', 'B1', 'P1A']);
    await reply('POST', servicesUrl, created, 201);
    await reply('GET', servicesUrl, [...services, created]);
    expect(text(element.querySelector('.notice'))).toBe('Service 301 saved.');
    await click('+ New service');
    expect(element.querySelector('.notice')).toBeNull();
  });

  it('07 should keep the filter and the scroll position after the drawer closes', async () => {
    await load();
    await typeFilter('filter-search', '10');
    const content = element.querySelector('mat-drawer-content') as HTMLElement;
    content.scrollTop = 40;
    element.querySelectorAll<HTMLElement>('tr.service')[0].click();
    await settle();
    expect(text(drawer().querySelector('h2'))).toBe('Edit service 101');
    pressEscape(drawer());
    await settle();
    expect(element.querySelector('app-service-drawer')).toBeNull();
    expect([filterValue('filter-search'), url(), content.scrollTop]).toEqual(['10', '/?q=10', 40]);
    expect(rows()).toHaveLength(3);
  });

  it('07 should clear the search on Escape only while no drawer is open', async () => {
    await load();
    await typeFilter('filter-search', '10');
    await click('+ New service');
    pressEscape(element.querySelector('#filter-search') as HTMLElement);
    await settle();
    expect(filterValue('filter-search')).toBe('10');
    pressEscape(drawer());
    await settle();
    pressEscape(element.querySelector('#filter-search') as HTMLElement);
    await settle();
    expect([filterValue('filter-search'), url()]).toEqual(['', '/']);
    expect(rows()).toHaveLength(5);
  });
});

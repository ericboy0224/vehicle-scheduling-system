import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { ApplicationInitStatus, signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { apiBaseUrl } from '../../core/api-base-url';
import { provideGeneratedClient } from '../../data-access/generated-client';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { ScheduleEditorPage } from './schedule-editor-page';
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

  beforeEach(async () => {
    version = signal<string | undefined>(undefined);
    TestBed.configureTestingModule({
      imports: [ScheduleEditorPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGeneratedClient(),
        { provide: ScheduleEventsGateway, useValue: { version } },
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

    expect(await nextNodeOptions()).toHaveLength(21);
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
    expect(text(drawer())).toContain('08:10:15–10:45');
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
});

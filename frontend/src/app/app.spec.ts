import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { provideGeneratedClient } from './data-access/generated-client';
import { ScheduleEventsGateway } from './data-access/gateways/schedule-events-gateway';

describe('App', () => {
  let lastApp: App;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGeneratedClient(),
        provideRouter(routes),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    }).compileComponents();
  });

  async function render(
    reply: (request: TestRequest) => void = (request) => request.flush({ status: 'ok' }),
  ) {
    const fixture = TestBed.createComponent(App);
    const httpTesting = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    reply(await vi.waitFor(() => httpTesting.expectOne('/api/health')));
    await fixture.whenStable();
    httpTesting.verify();
    lastApp = fixture.componentInstance;
    return fixture.nativeElement as HTMLElement;
  }

  async function waitForPageTitle(element: HTMLElement, title: string) {
    await vi.waitFor(() => expect(element.querySelector('h1')?.textContent).toBe(title));
  }

  it('should show a navigation link for each page', async () => {
    const element = await render();
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('mat-toolbar a'));
    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute('href')])).toEqual([
      ['Schedule Viewer', '/schedule-viewer'],
      ['Schedule Editor', '/schedule-editor'],
      ['Block Configuration', '/block-config'],
      ['Playback', '/playback'],
    ]);
  });

  it('should redirect the empty route to the Schedule Viewer', async () => {
    const element = await render();
    await TestBed.inject(Router).navigateByUrl('');
    await waitForPageTitle(element, 'Schedule Viewer');
    expect(TestBed.inject(Router).url).toBe('/schedule-viewer');
  });

  it('should say when the live updates stop', async () => {
    const stopped = signal(true);
    TestBed.overrideProvider(ScheduleEventsGateway, {
      useValue: { version: signal(undefined), connections: signal(0), stopped },
    });
    const element = await render();
    expect(element.querySelector('.live-notice')?.textContent?.trim()).toBe(
      'Live updates stopped. The page shows the last loaded data and connects again by itself.',
    );
    stopped.set(false);
    await TestBed.inject(Router).navigateByUrl('/playback');
    await vi.waitFor(() => expect(element.querySelector('.live-notice')).toBeNull());
  });

  it('should redirect an unknown route to the Schedule Viewer', async () => {
    const element = await render();
    await TestBed.inject(Router).navigateByUrl('/nope');
    await waitForPageTitle(element, 'Schedule Viewer');
    expect(TestBed.inject(Router).url).toBe('/schedule-viewer');
  });

  it('should open the Block Configuration page from its link', async () => {
    const element = await render();
    element.querySelector<HTMLAnchorElement>('a[href="/block-config"]')?.click();
    await waitForPageTitle(element, 'Block Configuration');
    expect(TestBed.inject(Router).url).toBe('/block-config');
    expect(element.querySelector('a[aria-current="page"]')?.textContent?.trim()).toBe(
      'Block Configuration',
    );
  });

  it('should keep the backend status in state and out of the navigation bar', async () => {
    const element = await render();
    expect(lastApp.backendStatus()).toBe('ok');
    expect(element.querySelector('mat-toolbar')?.textContent).not.toContain('Backend');
  });

  it('should hold the unreachable status when the call fails', async () => {
    await render((request) => request.flush(null, { status: 500, statusText: 'Server Error' }));
    expect(lastApp.backendStatus()).toBe('unreachable');
  });

  it('should ask before the user leaves the Block Configuration page with unsaved changes', async () => {
    const element = await render();
    const router = TestBed.inject(Router);
    const httpTesting = TestBed.inject(HttpTestingController);
    await router.navigateByUrl('/block-config');
    (await vi.waitFor(() => httpTesting.expectOne('/api/blocks'))).flush([
      { block_id: 'B1', traversal_time_s: 30 },
    ]);
    const input = await vi.waitFor(() => {
      const found = element.querySelector<HTMLInputElement>('#time-B1');
      expect(found).not.toBeNull();
      return found as HTMLInputElement;
    });
    input.value = '45';
    input.dispatchEvent(new Event('input'));

    const left = router.navigateByUrl('/playback');
    const stay = await vi.waitFor(() => {
      const found = Array.from(document.querySelectorAll('mat-dialog-container button')).find(
        (button) => button.textContent?.trim() === 'Stay',
      );
      expect(found).toBeDefined();
      return found as HTMLButtonElement;
    });
    stay.click();
    expect(await left).toBe(false);
    expect(router.url).toBe('/block-config');
  });
});

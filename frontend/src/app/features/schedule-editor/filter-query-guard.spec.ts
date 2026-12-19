import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filterQueryGuard } from './filter-query-guard';

@Component({ template: '' })
class EmptyPage {}

describe('filterQueryGuard', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'schedule-editor',
            component: EmptyPage,
            canActivate: [filterQueryGuard],
            runGuardsAndResolvers: 'paramsOrQueryParamsChange',
          },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  it('should keep a valid filter query', async () => {
    await harness.navigateByUrl('/schedule-editor?q=P1A&vehicle=V1&from=08:00&to=09:00');
    expect(TestBed.inject(Router).url).toBe(
      '/schedule-editor?q=P1A&vehicle=V1&from=08:00&to=09:00',
    );
  });

  it('should replace a query with bad values by its normal form', async () => {
    await harness.navigateByUrl('/schedule-editor');
    await harness.navigateByUrl('/schedule-editor?vehicle=V1,v1,X&from=25:99&to=8:30&page=2');
    expect(TestBed.inject(Router).url).toBe('/schedule-editor?vehicle=V1&to=08:30');
  });

  it('should keep a valid edit query and drop a bad one when it fixes the filter', async () => {
    await harness.navigateByUrl('/schedule-editor?q=570&edit=570');
    expect(TestBed.inject(Router).url).toBe('/schedule-editor?q=570&edit=570');
    await harness.navigateByUrl('/schedule-editor?q=570&vehicle=X&edit=570');
    expect(TestBed.inject(Router).url).toBe('/schedule-editor?q=570&edit=570');
    await harness.navigateByUrl('/schedule-editor?vehicle=X&edit=abc');
    expect(TestBed.inject(Router).url).toBe('/schedule-editor');
  });
});

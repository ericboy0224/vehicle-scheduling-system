import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { apiBaseUrl } from '../../core/api-base-url';
import { provideGeneratedClient } from '../generated-client';
import { toErrorResponse } from './error-response';
import { maxStopTimeS, minStopTimeS, ServicesGateway } from './services-gateway';

const servicesUrl = `${apiBaseUrl}/services`;

describe('ServicesGateway', () => {
  let gateway: ServicesGateway;
  let httpTesting: HttpTestingController;
  const input = {
    vehicle_id: 'V1',
    start_s: 28800,
    path: [{ node_id: 'Y' }, { node_id: 'B1' }, { node_id: 'P1A', stop_time_s: 60 }],
  };
  const service = {
    service_id: 101,
    vehicle_id: 'V1',
    start_s: 28800,
    end_s: 28890,
    path: [
      { node_id: 'Y', stop_time_s: null, arrival_s: 28800, departure_s: 28800 },
      { node_id: 'B1', stop_time_s: null, arrival_s: 28800, departure_s: 28830 },
      { node_id: 'P1A', stop_time_s: 60, arrival_s: 28830, departure_s: 28890 },
    ],
  };
  const conflictError = {
    code: 'new_conflict',
    message: 'The change adds a new conflict.',
    field_errors: [],
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideGeneratedClient()],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    gateway = TestBed.inject(ServicesGateway);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('should read the stop time range from the API contract', () => {
    expect([minStopTimeS, maxStopTimeS]).toEqual([0, 3600]);
  });

  it('should list the services', async () => {
    const services = gateway.list();
    const request = await vi.waitFor(() => httpTesting.expectOne(servicesUrl));
    expect(request.request.method).toBe('GET');
    request.flush([service]);
    expect(await services).toEqual([service]);
  });

  it('should create a service', async () => {
    const created = gateway.create(input);
    const request = await vi.waitFor(() => httpTesting.expectOne(servicesUrl));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(input);
    request.flush(service, { status: 201, statusText: 'Created' });
    expect(await created).toEqual(service);
  });

  it('should update a service', async () => {
    const updated = gateway.update(101, input);
    const request = await vi.waitFor(() => httpTesting.expectOne(`${servicesUrl}/101`));
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(input);
    request.flush(service);
    expect(await updated).toEqual(service);
  });

  it('should delete a service', async () => {
    const deleted = gateway.delete(101);
    const request = await vi.waitFor(() => httpTesting.expectOne(`${servicesUrl}/101`));
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(await deleted).toBeUndefined();
  });

  it('should reject a save with the error response of a 409', async () => {
    const created = gateway.create(input);
    const request = await vi.waitFor(() => httpTesting.expectOne(servicesUrl));
    request.flush(conflictError, { status: 409, statusText: 'Conflict' });
    await expect(created).rejects.toEqual(conflictError);
  });

  it('should send a dry run as JSON', async () => {
    const impact = { service, conflicts: [] };
    const dryRun = firstValueFrom(gateway.dryRun({ replaces: 101, service: input }));
    const request = httpTesting.expectOne(`${servicesUrl}/dry-run`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Content-Type')).toBe('application/json');
    expect(request.request.body).toEqual({ replaces: 101, service: input });
    request.flush(impact);
    expect(await dryRun).toEqual(impact);
  });

  it('should cancel a dry run when the caller unsubscribes', () => {
    const subscription = gateway.dryRun({ replaces: 101 }).subscribe();
    const request = httpTesting.expectOne(`${servicesUrl}/dry-run`);
    subscription.unsubscribe();
    expect(request.cancelled).toBe(true);
  });

  it('should fail a dry run with the error response', async () => {
    const fieldError = {
      code: 'invalid_path',
      message: 'The adjacency list does not allow Y to P1A.',
      field_errors: [{ field: 'service.path.1.node_id', message: 'Not linked.' }],
    };
    const dryRun = firstValueFrom(gateway.dryRun({ service: input }));
    httpTesting
      .expectOne(`${servicesUrl}/dry-run`)
      .flush(fieldError, { status: 422, statusText: 'Unprocessable Content' });
    await expect(dryRun).rejects.toEqual(fieldError);
  });

  it('should turn an unknown error into an unreachable error response', () => {
    expect(toErrorResponse(new Error('offline')).code).toBe('unreachable');
    expect(toErrorResponse(conflictError)).toBe(conflictError);
  });
});

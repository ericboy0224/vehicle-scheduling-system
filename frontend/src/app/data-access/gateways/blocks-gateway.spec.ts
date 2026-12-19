import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideGeneratedClient } from '../generated-client';
import { BlocksGateway, toErrorResponse } from './blocks-gateway';

describe('BlocksGateway', () => {
  let gateway: BlocksGateway;
  let httpTesting: HttpTestingController;
  const changes = [
    { block_id: 'B2', traversal_time_s: 45 },
    { block_id: 'B3', traversal_time_s: 60 },
  ];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideGeneratedClient()],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    gateway = TestBed.inject(BlocksGateway);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('should list the blocks', async () => {
    const blocks = gateway.list();
    const request = await vi.waitFor(() => httpTesting.expectOne('/api/blocks'));
    expect(request.request.method).toBe('GET');
    request.flush([{ block_id: 'B1', traversal_time_s: 30 }]);
    expect(await blocks).toEqual([{ block_id: 'B1', traversal_time_s: 30 }]);
  });

  it('should send a dry run for all changes', async () => {
    const dryRun = gateway.dryRun(changes);
    const request = await vi.waitFor(() => httpTesting.expectOne('/api/blocks/dry-run'));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ changes });
    request.flush({ changes, conflicts: [] });
    expect(await dryRun).toEqual({ changes, conflicts: [] });
  });

  it('should change the traversal times of all changes', async () => {
    const changed = gateway.change(changes);
    const request = await vi.waitFor(() => httpTesting.expectOne('/api/blocks'));
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ changes });
    request.flush(changes);
    expect(await changed).toEqual(changes);
  });

  it('should reject with the error response of the backend', async () => {
    const errorResponse = {
      code: 'unknown_block',
      message: 'Block B99 does not exist.',
      field_errors: [{ field: 'changes.0.block_id', message: 'Unknown block.' }],
    };
    const changed = gateway.change([{ block_id: 'B99', traversal_time_s: 60 }]);
    const request = await vi.waitFor(() => httpTesting.expectOne('/api/blocks'));
    request.flush(errorResponse, { status: 404, statusText: 'Not Found' });
    await expect(changed).rejects.toEqual(errorResponse);
  });

  it('should name the HTTP status when the list fails without an error response', async () => {
    const blocks = gateway.list();
    const request = await vi.waitFor(() => httpTesting.expectOne('/api/blocks'));
    request.flush(null, { status: 500, statusText: 'Internal Server Error' });
    await expect(blocks).rejects.toMatchObject({
      message: 'The backend failed with HTTP status 500. Try again later.',
    });
    expect(toErrorResponse(new Error('offline')).code).toBe('unexpected');
  });
});

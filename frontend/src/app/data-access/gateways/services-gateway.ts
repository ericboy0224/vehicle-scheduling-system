import {
  HttpClient,
  HttpErrorResponse,
  type HttpEvent,
  HttpEventType,
  type HttpResponse,
} from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, filter, map, type Observable, throwError } from 'rxjs';
import {
  createService,
  deleteService,
  listServices,
  type Service,
  type ServiceChange,
  type ServiceImpact,
  type ServiceInput,
  updateService,
} from '../generated';
import { client } from '../generated/client.gen';
import { PathNodeSchema, ServiceInputSchema } from '../generated/schemas.gen';
import { toErrorResponse } from './error-response';

export type {
  Conflict,
  PathNode,
  Service,
  ServiceChange,
  ServiceImpact,
  ServiceInput,
  TimedPathNode,
  TimedService,
} from '../generated';

const [stopTimeRange] = PathNodeSchema.properties.stop_time_s.anyOf;
export const minStopTimeS = stopTimeRange.minimum;
export const maxStopTimeS = stopTimeRange.maximum;
export const maxStartS = ServiceInputSchema.properties.start_s.maximum;

function isResponse<T>(event: HttpEvent<T>): event is HttpResponse<T> {
  return event.type === HttpEventType.Response;
}

function rejectWithErrorResponse(error: unknown): never {
  throw toErrorResponse(error);
}

@Injectable({ providedIn: 'root' })
export class ServicesGateway {
  private readonly http = inject(HttpClient);

  list(): Promise<Service[]> {
    return listServices({ throwOnError: true }).then(({ data }) => data, rejectWithErrorResponse);
  }

  create(service: ServiceInput): Promise<Service> {
    return createService({ body: service, throwOnError: true }).then(
      ({ data }) => data,
      rejectWithErrorResponse,
    );
  }

  update(serviceId: number, service: ServiceInput): Promise<Service> {
    return updateService({
      path: { service_id: serviceId },
      body: service,
      throwOnError: true,
    }).then(({ data }) => data, rejectWithErrorResponse);
  }

  delete(serviceId: number): Promise<void> {
    return deleteService({ path: { service_id: serviceId }, throwOnError: true }).then(
      () => undefined,
      rejectWithErrorResponse,
    );
  }

  dryRun(change: ServiceChange): Observable<ServiceImpact> {
    const request = client.requestOptions({
      method: 'POST',
      url: '/services/dry-run',
      body: change,
      headers: { 'Content-Type': 'application/json' },
    });
    return this.http.request<ServiceImpact>(request).pipe(
      filter(isResponse),
      map((response) => response.body as ServiceImpact),
      catchError((error: unknown) =>
        throwError(() => toErrorResponse(error instanceof HttpErrorResponse ? error.error : error)),
      ),
    );
  }
}

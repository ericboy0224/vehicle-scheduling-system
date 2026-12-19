import { HttpClient, type HttpEvent, HttpEventType, type HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, filter, map, type Observable, throwError } from 'rxjs';
import {
  createService,
  deleteService,
  getService,
  listServices,
  type Service,
  type ServiceChange,
  type ServiceImpact,
  type ServiceInput,
  updateService,
} from '../generated';
import { client } from '../generated/client.gen';
import { PathNodeSchema, ServiceInputSchema } from '../generated/schemas.gen';
import { emptyAnswerError, rejectWithErrorResponse, toErrorResponse } from './error-response';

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
export const vehicleIdPattern = new RegExp(ServiceInputSchema.properties.vehicle_id.pattern);
export const scheduleVersionHeader = 'Schedule-Version';

function isResponse<T>(event: HttpEvent<T>): event is HttpResponse<T> {
  return event.type === HttpEventType.Response;
}

@Injectable({ providedIn: 'root' })
export class ServicesGateway {
  private readonly http = inject(HttpClient);

  list(): Promise<{ services: Service[]; version: string | null }> {
    return listServices({ throwOnError: true }).then(
      ({ data, response }) => ({
        services: data,
        version: response.headers.get(scheduleVersionHeader),
      }),
      rejectWithErrorResponse,
    );
  }

  get(serviceId: number): Promise<Service> {
    return getService({ path: { service_id: serviceId }, throwOnError: true }).then(
      ({ data }) => data,
      rejectWithErrorResponse,
    );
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
      map((response) => {
        if (response.body === null) {
          throw emptyAnswerError;
        }
        return response.body;
      }),
      catchError((error: unknown) => throwError(() => toErrorResponse(error))),
    );
  }
}

import { Injectable } from '@angular/core';
import { readTimeline, type Timeline } from '../generated';
import { rejectWithErrorResponse } from './error-response';
import { scheduleVersionHeader } from './services-gateway';

export type { Timeline, VehicleTimeline } from '../generated';

export interface VersionedTimeline {
  timeline: Timeline;
  version: string | null;
}

@Injectable({ providedIn: 'root' })
export class TimelineGateway {
  read(): Promise<VersionedTimeline> {
    return readTimeline({ throwOnError: true }).then(
      ({ data, response }) => ({
        timeline: data,
        version: response.headers.get(scheduleVersionHeader),
      }),
      rejectWithErrorResponse,
    );
  }
}

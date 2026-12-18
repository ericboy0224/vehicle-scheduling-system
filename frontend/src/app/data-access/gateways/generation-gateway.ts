import { Injectable } from '@angular/core';
import {
  applyScheduleGeneration,
  dryRunScheduleGeneration,
  type GenerationInput,
  type GenerationPreview,
  readMinimumInterval,
  type ScheduleGeneration,
  type Service,
} from '../generated';
import { rejectWithErrorResponse } from './error-response';
import { scheduleVersionHeader } from './services-gateway';

export type { GenerationInput, GenerationPreview, StationWait } from '../generated';

export interface VersionedPreview {
  preview: GenerationPreview;
  version: string | null;
}

@Injectable({ providedIn: 'root' })
export class GenerationGateway {
  readMinimumInterval(): Promise<number> {
    return readMinimumInterval({ throwOnError: true }).then(
      ({ data }) => data.minimum_interval_s,
      rejectWithErrorResponse,
    );
  }

  dryRun(input: GenerationInput): Promise<VersionedPreview> {
    return dryRunScheduleGeneration({ body: input, throwOnError: true }).then(
      ({ data, response }) => ({
        preview: data,
        version: response.headers.get(scheduleVersionHeader),
      }),
      rejectWithErrorResponse,
    );
  }

  apply(generation: ScheduleGeneration): Promise<Service[]> {
    return applyScheduleGeneration({ body: generation, throwOnError: true }).then(
      ({ data }) => data,
      rejectWithErrorResponse,
    );
  }
}

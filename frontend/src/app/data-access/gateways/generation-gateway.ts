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
import { type ErrorResponse, rejectWithErrorResponse } from './error-response';
import { scheduleVersionHeader } from './services-gateway';

export type { GenerationInput, GenerationPreview, StationWait } from '../generated';

export interface VersionedPreview {
  preview: GenerationPreview;
  version: string;
}

export const missingVersionError: ErrorResponse = {
  code: 'missing_version',
  message: 'The preview came without a schedule version. Preview again.',
  field_errors: [],
};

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
      ({ data, response }) => {
        const version = response.headers.get(scheduleVersionHeader);
        if (version === null) {
          throw missingVersionError;
        }
        return { preview: data, version };
      },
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

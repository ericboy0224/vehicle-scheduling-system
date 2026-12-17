import { Injectable } from '@angular/core';
import {
  type Block,
  changeTraversalTimes,
  dryRunTraversalTimes,
  type ErrorResponse,
  type Impact,
  listBlocks,
  type TraversalTimeChange,
} from '../generated';
import { TraversalTimeChangeSchema } from '../generated/schemas.gen';

export type { Block, Conflict, ErrorResponse, Impact, TraversalTimeChange } from '../generated';

export const minTraversalTimeS = TraversalTimeChangeSchema.properties.traversal_time_s.minimum;
export const maxTraversalTimeS = TraversalTimeChangeSchema.properties.traversal_time_s.maximum;

const unreachableError: ErrorResponse = {
  code: 'unreachable',
  message: 'The backend did not answer.',
  field_errors: [],
};

function isErrorResponse(error: unknown): error is ErrorResponse {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    'message' in error &&
    'field_errors' in error &&
    Array.isArray(error.field_errors)
  );
}

export function toErrorResponse(error: unknown): ErrorResponse {
  return isErrorResponse(error) ? error : unreachableError;
}

@Injectable({ providedIn: 'root' })
export class BlocksGateway {
  list(): Promise<Block[]> {
    return listBlocks({ throwOnError: true }).then(({ data }) => data);
  }

  dryRun(changes: TraversalTimeChange[]): Promise<Impact> {
    return dryRunTraversalTimes({ body: { changes }, throwOnError: true }).then(({ data }) => data);
  }

  change(changes: TraversalTimeChange[]): Promise<Block[]> {
    return changeTraversalTimes({ body: { changes }, throwOnError: true }).then(({ data }) => data);
  }
}

import { Injectable } from '@angular/core';
import {
  type Block,
  changeTraversalTimes,
  dryRunTraversalTimes,
  type Impact,
  listBlocks,
  type TraversalTimeChange,
} from '../generated';
import { TraversalTimeChangeSchema } from '../generated/schemas.gen';
import { rejectWithErrorResponse } from './error-response';

export { toErrorResponse } from './error-response';

export type { Block, Conflict, ErrorResponse, Impact, TraversalTimeChange } from '../generated';

export const minTraversalTimeS = TraversalTimeChangeSchema.properties.traversal_time_s.minimum;
export const maxTraversalTimeS = TraversalTimeChangeSchema.properties.traversal_time_s.maximum;

@Injectable({ providedIn: 'root' })
export class BlocksGateway {
  list(): Promise<Block[]> {
    return listBlocks({ throwOnError: true }).then(({ data }) => data, rejectWithErrorResponse);
  }

  dryRun(changes: TraversalTimeChange[]): Promise<Impact> {
    return dryRunTraversalTimes({ body: { changes }, throwOnError: true }).then(
      ({ data }) => data,
      rejectWithErrorResponse,
    );
  }

  change(changes: TraversalTimeChange[]): Promise<Block[]> {
    return changeTraversalTimes({ body: { changes }, throwOnError: true }).then(
      ({ data }) => data,
      rejectWithErrorResponse,
    );
  }
}

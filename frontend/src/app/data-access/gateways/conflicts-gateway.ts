import { Injectable } from '@angular/core';
import { type Conflict, listConflicts } from '../generated';
import { rejectWithErrorResponse } from './error-response';

export type { Conflict } from '../generated';

export const conflictTitles: Record<Conflict['kind'], string> = {
  overlap: 'Overlap conflict',
  continuity: 'Continuity conflict',
  occupancy: 'Occupancy conflict',
  low_battery: 'Low-battery conflict',
  insufficient_charge: 'Insufficient-charge conflict',
};

@Injectable({ providedIn: 'root' })
export class ConflictsGateway {
  list(): Promise<Conflict[]> {
    return listConflicts({ throwOnError: true }).then(({ data }) => data, rejectWithErrorResponse);
  }
}

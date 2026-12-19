import { Injectable } from '@angular/core';
import { type Conflict, listConflicts } from '../generated';
import { rejectWithErrorResponse } from './error-response';
import { scheduleVersionHeader } from './services-gateway';

export type { Conflict } from '../generated';

export interface VersionedConflicts {
  conflicts: Conflict[];
  version: string | null;
}

export const conflictTitles: Record<Conflict['kind'], string> = {
  overlap: 'Overlap conflict',
  continuity: 'Continuity conflict',
  occupancy: 'Occupancy conflict',
  low_battery: 'Low-battery conflict',
  insufficient_charge: 'Insufficient-charge conflict',
  yard_return: 'Yard return warning',
};

@Injectable({ providedIn: 'root' })
export class ConflictsGateway {
  list(): Promise<VersionedConflicts> {
    return listConflicts({ throwOnError: true }).then(
      ({ data, response }) => ({
        conflicts: data,
        version: response.headers.get(scheduleVersionHeader),
      }),
      rejectWithErrorResponse,
    );
  }
}

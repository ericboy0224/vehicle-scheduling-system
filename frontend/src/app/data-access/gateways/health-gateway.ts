import { Injectable } from '@angular/core';
import { type Health, readHealth } from '../generated';

@Injectable({ providedIn: 'root' })
export class HealthGateway {
  read(): Promise<Health> {
    return readHealth({ throwOnError: true }).then(({ data }) => data);
  }
}

import { hourMinute } from './time-of-day';
import { isPlatform, nodeIds, stationIds, stationOf } from './track-graph';

export interface FilterableService {
  readonly service_id: number;
  readonly vehicle_id: string;
  readonly start_s: number;
  readonly end_s: number;
  readonly path: readonly { readonly node_id: string }[];
}

export interface ServiceFilter {
  readonly query: string;
  readonly vehicleIds: readonly string[];
  readonly fromS: number | null;
  readonly toS: number | null;
}

export type FilterQuery = Readonly<Record<'q' | 'vehicle' | 'from' | 'to', string | null>>;

export const noFilter: ServiceFilter = { query: '', vehicleIds: [], fromS: null, toS: null };

const nodeIdSet: ReadonlySet<string> = new Set(nodeIds);
const stationIdSet: ReadonlySet<string> = new Set(stationIds);
const vehiclePattern = /^V\d+$/;
const servicePattern = /^\d+$/;
const hourMinutePattern = /^(\d{1,2}):(\d{2})$/;

export function searchTokens(query: string): string[] {
  return query.replaceAll('#', ' ').toUpperCase().split(/\s+/).filter(Boolean);
}

function isKnownToken(token: string): boolean {
  return (
    servicePattern.test(token) ||
    vehiclePattern.test(token) ||
    stationIdSet.has(token) ||
    nodeIdSet.has(token)
  );
}

export function unknownTokens(query: string): string[] {
  return searchTokens(query).filter((token) => !isKnownToken(token));
}

function matchesToken(service: FilterableService, token: string): boolean {
  if (servicePattern.test(token)) {
    return String(service.service_id).startsWith(token);
  }
  if (vehiclePattern.test(token)) {
    return service.vehicle_id.toUpperCase() === token;
  }
  if (stationIdSet.has(token)) {
    return service.path.some(({ node_id }) => isPlatform(node_id) && stationOf(node_id) === token);
  }
  return nodeIdSet.has(token) && service.path.some(({ node_id }) => node_id === token);
}

export function matchesService(service: FilterableService, filter: ServiceFilter): boolean {
  return (
    (filter.vehicleIds.length === 0 || filter.vehicleIds.includes(service.vehicle_id)) &&
    (filter.fromS === null || service.end_s >= filter.fromS) &&
    (filter.toS === null || service.start_s <= filter.toS) &&
    searchTokens(filter.query).every((token) => matchesToken(service, token))
  );
}

export function isReversedRange(filter: ServiceFilter): boolean {
  return filter.fromS !== null && filter.toS !== null && filter.fromS > filter.toS;
}

export function isFilterActive(filter: ServiceFilter): boolean {
  return (
    searchTokens(filter.query).length > 0 ||
    filter.vehicleIds.length > 0 ||
    filter.fromS !== null ||
    filter.toS !== null
  );
}

function hourMinuteSeconds(text: string | null): number | null {
  const match = hourMinutePattern.exec(text ?? '');
  if (!match) {
    return null;
  }
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  return hours < 24 && minutes < 60 ? hours * 3600 + minutes * 60 : null;
}

export function filterToQuery(filter: ServiceFilter): FilterQuery {
  return {
    q: filter.query.trim() || null,
    vehicle: filter.vehicleIds.length > 0 ? filter.vehicleIds.join(',') : null,
    from: filter.fromS === null ? null : hourMinute(filter.fromS),
    to: filter.toS === null ? null : hourMinute(filter.toS),
  };
}

export function filterFromQuery(query: Partial<FilterQuery>): ServiceFilter {
  return {
    query: query.q ?? '',
    vehicleIds: (query.vehicle ?? '')
      .split(',')
      .map((vehicleId) => vehicleId.trim().toUpperCase())
      .filter((vehicleId) => vehiclePattern.test(vehicleId)),
    fromS: hourMinuteSeconds(query.from ?? null),
    toS: hourMinuteSeconds(query.to ?? null),
  };
}

export function isSameFilter(first: ServiceFilter, second: ServiceFilter): boolean {
  const [a, b] = [filterToQuery(first), filterToQuery(second)];
  return a.q === b.q && a.vehicle === b.vehicle && a.from === b.from && a.to === b.to;
}

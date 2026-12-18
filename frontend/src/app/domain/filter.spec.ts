import {
  type FilterableService,
  filterFromQuery,
  filterQueryOf,
  filterToQuery,
  maxQueryLength,
  normalQuery,
  isFilterActive,
  isReversedRange,
  isSameFilter,
  matchesService,
  noFilter,
  type ServiceFilter,
  searchTokens,
  unknownTokens,
} from './filter';

function service(
  serviceId: number,
  vehicleId: string,
  startS: number,
  endS: number,
  nodeIds: string[],
): FilterableService {
  return {
    service_id: serviceId,
    vehicle_id: vehicleId,
    start_s: startS,
    end_s: endS,
    path: nodeIds.map((nodeId) => ({ node_id: nodeId })),
  };
}

const loop = service(412, 'V2', 36000, 36478, ['P1A', 'B3', 'B5', 'P2A', 'B6', 'B7', 'P3A']);
const yardRun = service(41, 'V1', 35000, 35030, ['Y', 'B1', 'P1A']);
const other = service(520, 'V3', 40000, 40030, ['P1B', 'B2', 'Y']);
const all = [loop, yardRun, other];

function matching(filter: Partial<ServiceFilter>): number[] {
  return all
    .filter((candidate) => matchesService(candidate, { ...noFilter, ...filter }))
    .map((candidate) => candidate.service_id);
}

describe('service filter', () => {
  it('should match every service with no filter', () => {
    expect(matching({})).toEqual([412, 41, 520]);
    expect(isFilterActive(noFilter)).toBe(false);
  });

  it('should match a service ID prefix', () => {
    expect(matching({ query: '41' })).toEqual([412, 41]);
    expect(matching({ query: '#412' })).toEqual([412]);
    expect(matching({ query: '12' })).toEqual([]);
  });

  it('should match a vehicle in any case', () => {
    expect(matching({ query: 'v2' })).toEqual([412]);
    expect(matching({ query: 'V20' })).toEqual([]);
  });

  it('should match a node of the path', () => {
    expect(matching({ query: 'b7' })).toEqual([412]);
    expect(matching({ query: 'Y' })).toEqual([41, 520]);
    expect(matching({ query: 'P3B' })).toEqual([]);
  });

  it('should match a station through either platform', () => {
    expect(matching({ query: 'S1' })).toEqual([412, 41, 520]);
    expect(matching({ query: 'S3' })).toEqual([412]);
  });

  it('should match a service that overlaps the time range', () => {
    expect(matching({ fromS: 36478 })).toEqual([412, 520]);
    expect(matching({ toS: 35000 })).toEqual([41]);
    expect(matching({ fromS: 35031, toS: 35999 })).toEqual([]);
    expect(matching({ fromS: 36000, toS: 36000 })).toEqual([412]);
  });

  it('should match only when every token and every control match', () => {
    expect(matching({ query: '41 P1A' })).toEqual([412, 41]);
    expect(matching({ query: '41 Y' })).toEqual([41]);
    expect(matching({ query: '41', vehicleIds: ['V2', 'V3'] })).toEqual([412]);
    expect(matching({ query: 'P1A', vehicleIds: ['V1'], fromS: 36000 })).toEqual([]);
  });

  it('should match no service for an unknown token and name it', () => {
    expect(matching({ query: 'P1A hello' })).toEqual([]);
    expect(unknownTokens('P1A hello S9 #7')).toEqual(['HELLO', 'S9']);
  });

  it('should ignore blank text', () => {
    expect(searchTokens('  ')).toEqual([]);
    expect(isFilterActive({ ...noFilter, query: ' # ' })).toBe(false);
    expect(isFilterActive({ ...noFilter, toS: 0 })).toBe(true);
  });

  it('should write the filter to a URL query and read it back', () => {
    const filter = { query: '41 P1A', vehicleIds: ['V1', 'V2'], fromS: 36000, toS: 39600 };
    const query = filterToQuery(filter);
    expect(query).toEqual({ q: '41 P1A', vehicle: 'V1,V2', from: '10:00', to: '11:00' });
    expect(filterFromQuery(query)).toEqual(filter);
    expect(filterToQuery(noFilter)).toEqual({ q: null, vehicle: null, from: null, to: null });
  });

  it('should drop a URL value that is not valid', () => {
    expect(filterFromQuery({ vehicle: 'v1,X,,V3', from: '25:00', to: 'noon' })).toEqual({
      ...noFilter,
      vehicleIds: ['V1', 'V3'],
    });
  });

  it('should treat two filters with one URL query as the same filter', () => {
    const filter = { ...noFilter, query: '10 ', vehicleIds: ['V1'] };
    expect(isSameFilter(filter, { ...filter, query: '10' })).toBe(true);
    expect(isSameFilter(filter, { ...filter, vehicleIds: ['V2'] })).toBe(false);
    expect(isSameFilter(filter, { ...filter, fromS: 0 })).toBe(false);
  });

  it('should find a time range whose From is after its To', () => {
    expect(isReversedRange({ ...noFilter, fromS: 36060, toS: 36000 })).toBe(true);
    expect(isReversedRange({ ...noFilter, fromS: 36000, toS: 36000 })).toBe(false);
    expect(isReversedRange({ ...noFilter, fromS: 36060 })).toBe(false);
  });

  it.each([
    ['a valid query', { q: 'P1A', vehicle: 'V1,V2', from: '08:00', to: '09:30' }, null],
    [
      'a time that is not valid',
      { q: null, vehicle: null, from: '25:99', to: '09:30' },
      { q: null, vehicle: null, from: null, to: '09:30' },
    ],
    [
      'a vehicle twice',
      { q: null, vehicle: 'V1,v1,V2', from: null, to: null },
      { q: null, vehicle: 'V1,V2', from: null, to: null },
    ],
    [
      'a vehicle that is not valid',
      { q: null, vehicle: 'X', from: null, to: null },
      { q: null, vehicle: null, from: null, to: null },
    ],
    [
      'a blank search',
      { q: '  ', vehicle: null, from: null, to: null },
      { q: null, vehicle: null, from: null, to: null },
    ],
    [
      'a short time',
      { q: null, vehicle: null, from: '8:00', to: null },
      { q: null, vehicle: null, from: '08:00', to: null },
    ],
    [
      'a long search',
      { q: 'Y'.repeat(150), vehicle: null, from: null, to: null },
      { q: 'Y'.repeat(maxQueryLength), vehicle: null, from: null, to: null },
    ],
  ])('should give the normal URL query for %s', (_name, query, normal) => {
    expect(normalQuery(query)).toEqual(normal);
  });

  it('should read the filter keys from URL params', () => {
    const params = new URLSearchParams('q=Y&vehicle=V1&other=1');
    expect(filterQueryOf(params)).toEqual({ q: 'Y', vehicle: 'V1', from: null, to: null });
  });
});

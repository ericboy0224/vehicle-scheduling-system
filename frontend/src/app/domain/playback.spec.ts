import {
  activeConflicts,
  clampTime,
  nextPlaybackTime,
  openingTime,
  playbackRange,
  type TimelineVehicle,
  vehicleStateAt,
} from './playback';

const v1: TimelineVehicle = {
  vehicle_id: 'V1',
  occupancy_intervals: [
    { node_id: 'Y', start_s: 0, end_s: 28800, service_id: null },
    { node_id: 'B1', start_s: 28800, end_s: 28830, service_id: 101 },
    { node_id: 'P1A', start_s: 28830, end_s: 28890, service_id: 101 },
    { node_id: 'B1', start_s: 28890, end_s: 28920, service_id: 101 },
    { node_id: 'Y', start_s: 28920, end_s: 29000, service_id: null },
    { node_id: 'Y', start_s: 29000, end_s: 29000, service_id: 102 },
    { node_id: 'B1', start_s: 29000, end_s: 29030, service_id: 102 },
    { node_id: 'P1A', start_s: 29030, end_s: 29090, service_id: 102 },
    { node_id: 'P1A', start_s: 29090, end_s: 86400, service_id: null },
  ],
  battery_levels: [
    { time_s: 0, level: 80 },
    { time_s: 28800, level: 79 },
    { time_s: 28890, level: 78 },
    { time_s: 28932, level: 79 },
    { time_s: 28944, level: 80 },
    { time_s: 29000, level: 79 },
  ],
};

const v2: TimelineVehicle = {
  vehicle_id: 'V2',
  occupancy_intervals: [
    { node_id: 'Y', start_s: 0, end_s: 30000, service_id: null },
    { node_id: 'B2', start_s: 30000, end_s: 30030, service_id: 201 },
    { node_id: 'P1B', start_s: 30030, end_s: 30090, service_id: 201 },
    { node_id: 'P1B', start_s: 30090, end_s: 86400, service_id: null },
  ],
  battery_levels: [
    { time_s: 0, level: 80 },
    { time_s: 30000, level: 79 },
  ],
};

describe('playback', () => {
  it('should span the range from the first service start to the last service end', () => {
    expect(playbackRange([v1, v2])).toEqual({ startS: 28800, endS: 30090 });
    expect(playbackRange([])).toBeNull();
  });

  it('should open at the current time inside the range, else at the start', () => {
    const range = { startS: 100, endS: 200 };
    expect(openingTime(range, 150)).toBe(150);
    expect(openingTime(range, 50)).toBe(100);
    expect(openingTime(range, 250)).toBe(100);
    expect(clampTime(range, 250)).toBe(200);
    expect(clampTime(range, 50)).toBe(100);
  });

  it('should move the playback time by the speed and stop at the end', () => {
    const range = { startS: 100, endS: 200 };
    expect(nextPlaybackTime(range, 100, 0.5, 60)).toBe(130);
    expect(nextPlaybackTime(range, 190, 1, 60)).toBe(200);
  });

  it('should place a vehicle on a block at a straight-line fraction from its entry', () => {
    expect(vehicleStateAt(v1, 28815)).toEqual({
      vehicleId: 'V1',
      nodeId: 'B1',
      fromNodeId: 'Y',
      fraction: 0.5,
      serviceId: 101,
      activity: 'service',
      batteryLevel: 79,
    });
    expect(vehicleStateAt(v1, 28899)).toMatchObject({
      nodeId: 'B1',
      fromNodeId: 'P1A',
      fraction: 0.3,
      batteryLevel: 78,
    });
  });

  it('should keep a vehicle at a platform with no fraction', () => {
    expect(vehicleStateAt(v1, 28830)).toMatchObject({
      nodeId: 'P1A',
      fraction: null,
      serviceId: 101,
      activity: 'service',
    });
  });

  it('should name an idle hold at a platform and in the yard', () => {
    expect(vehicleStateAt(v1, 100)).toMatchObject({ nodeId: 'Y', activity: 'yard' });
    expect(vehicleStateAt(v1, 28925)).toMatchObject({
      nodeId: 'Y',
      activity: 'charging',
      batteryLevel: 78,
    });
    expect(vehicleStateAt(v1, 28950)).toMatchObject({
      nodeId: 'Y',
      activity: 'yard',
      batteryLevel: 80,
    });
    expect(vehicleStateAt(v1, 40000)).toMatchObject({
      nodeId: 'P1A',
      serviceId: null,
      activity: 'idle',
      batteryLevel: 79,
    });
  });

  it('should follow the sorted intervals of two overlapping services of one vehicle', () => {
    const overlapping: TimelineVehicle = {
      vehicle_id: 'V1',
      occupancy_intervals: [
        { node_id: 'Y', start_s: 0, end_s: 100, service_id: null },
        { node_id: 'B1', start_s: 100, end_s: 130, service_id: 1 },
        { node_id: 'B2', start_s: 120, end_s: 150, service_id: 2 },
        { node_id: 'B3', start_s: 130, end_s: 160, service_id: 1 },
        { node_id: 'P1B', start_s: 150, end_s: 86400, service_id: null },
        { node_id: 'B5', start_s: 160, end_s: 190, service_id: 1 },
      ],
      battery_levels: [
        { time_s: 0, level: 80 },
        { time_s: 100, level: 79 },
        { time_s: 120, level: 76 },
        { time_s: 130, level: 78 },
        { time_s: 160, level: 77 },
      ],
    };
    expect(vehicleStateAt(overlapping, 125)).toMatchObject({
      nodeId: 'B2',
      serviceId: 2,
      batteryLevel: 76,
    });
    expect(vehicleStateAt(overlapping, 140)).toMatchObject({
      nodeId: 'B3',
      fromNodeId: 'B2',
      serviceId: 1,
      batteryLevel: 78,
    });
  });

  it('should list only the conflicts that hold the playback time', () => {
    const conflicts = [
      { start_s: 10, end_s: 20 },
      { start_s: 30, end_s: 30 },
    ];
    expect(activeConflicts(conflicts, 15)).toEqual([conflicts[0]]);
    expect(activeConflicts(conflicts, 30)).toEqual([conflicts[1]]);
    expect(activeConflicts(conflicts, 25)).toEqual([]);
  });

  it('should end a conflict before its end time, like the backend detector', () => {
    const conflicts = [{ start_s: 10, end_s: 20 }];
    expect(activeConflicts(conflicts, 10)).toEqual(conflicts);
    expect(activeConflicts(conflicts, 19.5)).toEqual(conflicts);
    expect(activeConflicts(conflicts, 20)).toEqual([]);
  });

  it('should stretch the range to cover every conflict, to at most 23:59:59', () => {
    expect(playbackRange([v1, v2], [{ start_s: 30090, end_s: 86400 }])).toEqual({
      startS: 28800,
      endS: 86399,
    });
    expect(playbackRange([v1, v2], [{ start_s: 100, end_s: 200 }])).toEqual({
      startS: 100,
      endS: 30090,
    });
    expect(playbackRange([], [{ start_s: 100, end_s: 200 }])).toBeNull();
  });
});

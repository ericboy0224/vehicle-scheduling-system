import { byVehicleNumber, groupByVehicle, vehicleNumber } from './vehicle';

describe('vehicle', () => {
  it('should read the number of a vehicle ID', () => {
    expect(vehicleNumber('V12')).toBe(12);
  });

  it('should order vehicle IDs by number', () => {
    expect(['V10', 'V2', 'V1'].sort(byVehicleNumber)).toEqual(['V1', 'V2', 'V10']);
  });

  it('should group items by vehicle in vehicle order and keep the item order', () => {
    const items = [
      { vehicle_id: 'V10', id: 1 },
      { vehicle_id: 'V2', id: 2 },
      { vehicle_id: 'V10', id: 3 },
    ];
    expect(groupByVehicle(items)).toEqual([
      ['V2', [items[1]]],
      ['V10', [items[0], items[2]]],
    ]);
  });
});

export function vehicleNumber(vehicleId: string): number {
  return Number(vehicleId.slice(1));
}

export function byVehicleNumber(a: string, b: string): number {
  return vehicleNumber(a) - vehicleNumber(b);
}

export function groupByVehicle<T extends { readonly vehicle_id: string }>(
  items: readonly T[],
): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    groups.set(item.vehicle_id, [...(groups.get(item.vehicle_id) ?? []), item]);
  }
  return [...groups].sort(([a], [b]) => byVehicleNumber(a, b));
}

import { signal } from '@angular/core';
import { type ScheduleEventsGateway } from '../gateways/schedule-events-gateway';
import { reloadOnReconnect } from './reload-on-reconnect';

describe('reloadOnReconnect', () => {
  function setup() {
    const connections = signal(0);
    const reload = reloadOnReconnect({ connections } as unknown as ScheduleEventsGateway);
    expect(reload.key()).toBe(0);
    return { connections, reload };
  }

  it('should keep the key after a reconnect when the last read worked', async () => {
    const { connections, reload } = setup();
    await reload.watch(Promise.resolve('blocks'));
    connections.set(1);
    expect(reload.key()).toBe(0);
  });

  it('should change the key after a reconnect when the last read failed', async () => {
    const { connections, reload } = setup();
    await expect(reload.watch(Promise.reject(new Error('down')))).rejects.toThrow('down');
    connections.set(1);
    expect(reload.key()).toBe(1);
    await reload.watch(Promise.resolve('blocks'));
    connections.set(2);
    expect(reload.key()).toBe(1);
  });
});

import { TestBed } from '@angular/core/testing';
import { readIntervalMs, reconnectDelayMs, ScheduleEventsGateway } from './schedule-events-gateway';

class FakeEventSource extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static readonly opened: FakeEventSource[] = [];
  readyState = FakeEventSource.OPEN;

  constructor(readonly url: string) {
    super();
    FakeEventSource.opened.push(this);
  }

  send(version: string): void {
    this.dispatchEvent(new MessageEvent('schedule_changed', { data: version }));
  }

  fail(readyState: number): void {
    this.readyState = readyState;
    this.dispatchEvent(new Event('error'));
  }

  open(): void {
    this.dispatchEvent(new Event('open'));
  }

  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }
}

describe('ScheduleEventsGateway', () => {
  let gateway: ScheduleEventsGateway;
  const latest = () => FakeEventSource.opened.at(-1) as FakeEventSource;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.opened.length = 0;
    vi.stubGlobal('EventSource', FakeEventSource);
    gateway = TestBed.inject(ScheduleEventsGateway);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('should open one stream on the events route', () => {
    expect(FakeEventSource.opened.map((source) => source.url)).toEqual(['/api/events']);
    expect(gateway.version()).toBeUndefined();
  });

  it('should turn each schedule event into the version', () => {
    latest().send('a-0');
    expect(gateway.version()).toBe('a-0');
    vi.advanceTimersByTime(readIntervalMs);
    latest().send('a-1');
    expect(gateway.version()).toBe('a-1');
  });

  it('should change the version at most once in the read interval', () => {
    latest().send('a-0');
    latest().send('a-1');
    latest().send('a-2');
    expect(gateway.version()).toBe('a-0');
    vi.advanceTimersByTime(readIntervalMs);
    expect(gateway.version()).toBe('a-2');
  });

  it('should leave a reconnect to the browser while the stream connects again', () => {
    latest().fail(FakeEventSource.CONNECTING);
    vi.advanceTimersByTime(reconnectDelayMs);
    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('should open a new stream after the stream closes', () => {
    latest().send('a-0');
    const closed = latest();
    closed.fail(FakeEventSource.CLOSED);
    vi.advanceTimersByTime(reconnectDelayMs);
    expect(FakeEventSource.opened).toHaveLength(2);
    expect(closed.readyState).toBe(FakeEventSource.CLOSED);
    vi.advanceTimersByTime(readIntervalMs);
    latest().send('b-0');
    expect(gateway.version()).toBe('b-0');
  });

  it('should count each open connection', () => {
    expect(gateway.connections()).toBe(0);
    latest().open();
    expect(gateway.connections()).toBe(1);
    latest().fail(FakeEventSource.CLOSED);
    vi.advanceTimersByTime(reconnectDelayMs);
    latest().open();
    expect(gateway.connections()).toBe(2);
  });

  it('should say when the live updates stop and when they start again', () => {
    expect(gateway.stopped()).toBe(false);
    latest().open();
    latest().fail(FakeEventSource.CONNECTING);
    expect(gateway.stopped()).toBe(true);
    latest().open();
    expect(gateway.stopped()).toBe(false);
  });

  it('should close the stream when the application ends', () => {
    TestBed.resetTestingModule();
    expect(latest().readyState).toBe(FakeEventSource.CLOSED);
  });
});

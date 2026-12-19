import {
  computed,
  inject,
  Injectable,
  linkedSignal,
  type OnDestroy,
  resource,
  signal,
} from '@angular/core';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { TimelineGateway } from '../../data-access/gateways/timeline-gateway';
import { reloadOnReconnect } from '../../data-access/stores/reload-on-reconnect';
import {
  activeConflicts,
  defaultSpeed,
  nextPlaybackTime,
  openingTime,
  playbackRange,
  type PlaybackRange,
  type PlaybackSpeed,
  vehicleStateAt,
} from '../../domain/playback';
import { clampTime, isInside } from '../../domain/time-range';
import { isYard } from '../../domain/track-graph';
import { byVehicleNumber } from '../../domain/vehicle';
import { keysAt, levelByKey } from '../../shared/conflict-list/conflict-list';
import { type Mark } from '../../shared/track-map/track-map';
import { currentTime, secondsNow } from '../../shared/clock';

export const nowIntervalMs = 1000;
export const maxFrameS = 0.25;

@Injectable()
export class PlaybackStore implements OnDestroy {
  private readonly gateway = inject(TimelineGateway);
  private readonly events = inject(ScheduleEventsGateway);
  private frame: number | null = null;
  private lastFrameMs = 0;

  private readonly reconnect = reloadOnReconnect(this.events);
  readonly timeline = resource({
    params: () => this.reconnect.key(),
    loader: () => this.reconnect.watch(this.gateway.read()),
  });
  private readonly shown = computed(() =>
    this.timeline.hasValue() ? this.timeline.value() : undefined,
  );
  readonly vehicleTimelines = computed(() =>
    [...(this.shown()?.timeline.vehicles ?? [])].sort((a, b) =>
      byVehicleNumber(a.vehicle_id, b.vehicle_id),
    ),
  );
  readonly conflicts = computed(() => this.shown()?.timeline.conflicts ?? []);
  readonly range = computed(() => playbackRange(this.vehicleTimelines(), this.conflicts()));
  readonly isEmpty = computed(() => this.shown() !== undefined && this.range() === null);
  readonly scheduleChanged = computed(() => {
    const event = this.events.version();
    const shown = this.shown();
    return (
      event !== undefined &&
      shown !== undefined &&
      !this.timeline.isLoading() &&
      event !== shown.version
    );
  });

  readonly now = currentTime(nowIntervalMs);
  readonly canJumpToNow = computed(() => {
    const range = this.range();
    return range !== null && isInside(range, this.now());
  });

  readonly playing = signal(false);
  readonly speed = signal<PlaybackSpeed>(defaultSpeed);
  readonly playbackTimeS = linkedSignal<PlaybackRange | null, number>({
    source: () => this.range(),
    computation: (range, previous) => {
      const keptS = previous?.value ?? Number.NaN;
      if (range === null) {
        return keptS;
      }
      return Number.isNaN(keptS) ? openingTime(range, secondsNow()) : clampTime(range, keptS);
    },
  });

  readonly vehicles = computed(() =>
    this.vehicleTimelines().map((vehicle) => vehicleStateAt(vehicle, this.playbackTimeS())),
  );
  readonly activeConflicts = computed(() =>
    activeConflicts(this.conflicts(), this.playbackTimeS()),
  );
  readonly nodeLevels = computed(() =>
    levelByKey(this.activeConflicts(), (conflict) => conflict.node_ids),
  );
  readonly conflictNodeIds = computed(() => keysAt(this.nodeLevels(), 'error'));
  readonly warningNodeIds = computed(() => keysAt(this.nodeLevels(), 'warning'));
  readonly marks = computed<Mark[]>(() =>
    this.vehicles().map((vehicle) => ({
      nodeId: vehicle.nodeId,
      label: vehicle.vehicleId,
      fromNodeId: vehicle.fromNodeId ?? undefined,
      fraction: vehicle.fraction ?? undefined,
    })),
  );
  readonly heldNodeIds = computed(() =>
    this.vehicles()
      .map((vehicle) => vehicle.nodeId)
      .filter((nodeId) => !isYard(nodeId)),
  );

  ngOnDestroy(): void {
    this.pause();
  }

  play(): void {
    const range = this.range();
    if (range === null || this.playing()) {
      return;
    }
    if (this.playbackTimeS() >= range.endS) {
      this.playbackTimeS.set(range.startS);
    }
    this.playing.set(true);
    this.lastFrameMs = performance.now();
    this.frame = requestAnimationFrame((timeMs) => this.step(timeMs));
  }

  pause(): void {
    this.playing.set(false);
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  }

  toggle(): void {
    if (this.playing()) {
      this.pause();
    } else {
      this.play();
    }
  }

  seek(timeS: number): void {
    const range = this.range();
    if (range !== null) {
      this.playbackTimeS.set(clampTime(range, timeS));
    }
  }

  jumpToNow(): void {
    this.seek(secondsNow());
  }

  reload(): void {
    this.timeline.reload();
  }

  private step(timeMs: number): void {
    const range = this.range();
    if (range === null) {
      this.pause();
      return;
    }
    const elapsedS = Math.min(Math.max((timeMs - this.lastFrameMs) / 1000, 0), maxFrameS);
    this.lastFrameMs = timeMs;
    const next = nextPlaybackTime(range, this.playbackTimeS(), elapsedS, this.speed());
    this.playbackTimeS.set(next);
    if (next >= range.endS) {
      this.pause();
      return;
    }
    this.frame = requestAnimationFrame((nextMs) => this.step(nextMs));
  }
}

import { computed, inject, Injectable, linkedSignal, resource, signal } from '@angular/core';
import { type ErrorResponse, toErrorResponse } from '../../data-access/gateways/error-response';
import {
  GenerationGateway,
  type GenerationInput,
  type GenerationPreview,
} from '../../data-access/gateways/generation-gateway';
import { ScheduleEventsGateway } from '../../data-access/gateways/schedule-events-gateway';
import { maxStartS } from '../../data-access/gateways/services-gateway';
import { secondsOfDay, timeOfDay } from '../../domain/time-of-day';
import { hasBlockingConflict } from '../../shared/conflict-list/conflict-list';
import { type WriteState } from './schedule-editor-store';

export const defaultMinutes = 5;
export const defaultSeconds = 0;
export const defaultStartS = 8 * 3600;
export const defaultEndS = 18 * 3600;

export type PreviewState =
  | { state: 'idle'; scheduleChanged?: true }
  | { state: 'loading' }
  | { state: 'done'; preview: GenerationPreview; version: string }
  | { state: 'failed'; error: ErrorResponse };

const inputFields = ['interval_s', 'start_s', 'end_s'] as const;
type InputField = (typeof inputFields)[number];

function isInputField(field: string): field is InputField {
  return (inputFields as readonly string[]).includes(field);
}

function isWhole(value: number | null, maximum: number): value is number {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= maximum;
}

function clockSeconds(time: Date | null): number | null {
  const seconds = secondsOfDay(time);
  return seconds !== null && seconds <= maxStartS ? seconds : null;
}

@Injectable()
export class GenerationStore {
  private readonly gateway = inject(GenerationGateway);
  private readonly events = inject(ScheduleEventsGateway);

  readonly open = signal(false);
  readonly minutes = signal<number | null>(defaultMinutes);
  readonly seconds = signal<number | null>(defaultSeconds);
  readonly startTime = signal<Date | null>(timeOfDay(defaultStartS));
  readonly endTime = signal<Date | null>(timeOfDay(defaultEndS));

  readonly minimum = resource({
    params: () => (this.open() ? { version: this.events.version() } : undefined),
    loader: () => this.gateway.readMinimumInterval(),
  });
  readonly minimumS = computed(() => (this.minimum.hasValue() ? this.minimum.value() : null));

  readonly intervalS = computed(() => {
    const minutes = this.minutes();
    const seconds = this.seconds();
    if (!isWhole(minutes, Math.floor(maxStartS / 60)) || !isWhole(seconds, 59)) {
      return null;
    }
    const interval = minutes * 60 + seconds;
    return interval > 0 && interval <= maxStartS ? interval : null;
  });
  readonly startS = computed(() => clockSeconds(this.startTime()));
  readonly endS = computed(() => clockSeconds(this.endTime()));
  readonly input = computed<GenerationInput | null>(() => {
    const intervalS = this.intervalS();
    const startS = this.startS();
    const endS = this.endS();
    if (intervalS === null || startS === null || endS === null) {
      return null;
    }
    return { interval_s: intervalS, start_s: startS, end_s: endS };
  });
  readonly hasChange = computed(
    () =>
      this.minutes() !== defaultMinutes ||
      this.seconds() !== defaultSeconds ||
      secondsOfDay(this.startTime()) !== defaultStartS ||
      secondsOfDay(this.endTime()) !== defaultEndS,
  );

  readonly previewState = linkedSignal<
    { input: GenerationInput | null; version: string | undefined },
    PreviewState
  >({
    source: () => ({ input: this.input(), version: this.events.version() }),
    computation: (source, previous) => {
      const kept = previous?.value;
      const sameInput = previous?.source.input === source.input;
      if (kept?.state === 'done' && sameInput) {
        return kept.version === source.version ? kept : { state: 'idle', scheduleChanged: true };
      }
      return kept?.state === 'idle' && kept.scheduleChanged && sameInput ? kept : { state: 'idle' };
    },
  });
  readonly scheduleChanged = computed(() => {
    const state = this.previewState();
    return state.state === 'idle' && state.scheduleChanged === true;
  });
  readonly preview = computed(() => {
    const state = this.previewState();
    return state.state === 'done' ? state.preview : null;
  });

  readonly intervalError = computed(() =>
    this.intervalS() === null
      ? 'Enter whole minutes, and seconds from 0 to 59.'
      : this.fieldError('interval_s'),
  );
  readonly startError = computed(() =>
    this.startS() === null ? 'Enter a time such as 08:00:00.' : this.fieldError('start_s'),
  );
  readonly endError = computed(() =>
    this.endS() === null ? 'Enter a time up to 23:59:59.' : this.fieldError('end_s'),
  );
  readonly previewError = computed(() => {
    const state = this.previewState();
    if (state.state !== 'failed') {
      return null;
    }
    const others = state.error.field_errors.filter((error) => !isInputField(error.field));
    return others.length > 0 || state.error.field_errors.length === 0
      ? { ...state.error, field_errors: others }
      : null;
  });

  readonly applyState = signal<WriteState>(null);
  readonly applying = computed(() => this.applyState()?.state === 'writing');
  readonly canPreview = computed(
    () =>
      this.input() !== null &&
      this.intervalError() === null &&
      this.previewState().state !== 'loading' &&
      !this.applying(),
  );
  readonly canApply = computed(() => {
    const preview = this.preview();
    return preview !== null && !hasBlockingConflict(preview.conflicts) && !this.applying();
  });

  private fieldError(field: InputField): string | null {
    const state = this.previewState();
    if (state.state !== 'failed') {
      return null;
    }
    return state.error.field_errors.find((error) => error.field === field)?.message ?? null;
  }

  openDrawer(): void {
    this.minutes.set(defaultMinutes);
    this.seconds.set(defaultSeconds);
    this.startTime.set(timeOfDay(defaultStartS));
    this.endTime.set(timeOfDay(defaultEndS));
    this.previewState.set({ state: 'idle' });
    this.applyState.set(null);
    this.open.set(true);
  }

  openApply(): void {
    this.applyState.set(null);
  }

  closeDrawer(): void {
    if (!this.applying()) {
      this.open.set(false);
    }
  }

  async runPreview(): Promise<void> {
    const input = this.input();
    if (!this.canPreview() || input === null) {
      return;
    }
    this.previewState.set({ state: 'loading' });
    try {
      const { preview, version } = await this.gateway.dryRun(input);
      if (this.input() === input) {
        this.previewState.set({ state: 'done', preview, version });
      }
    } catch (error) {
      if (this.input() === input) {
        this.previewState.set({ state: 'failed', error: toErrorResponse(error) });
      }
    }
  }

  async apply(): Promise<boolean> {
    const input = this.input();
    const state = this.previewState();
    if (!this.canApply() || input === null || state.state !== 'done') {
      return false;
    }
    this.applyState.set({ state: 'writing' });
    try {
      await this.gateway.apply({ ...input, schedule_version: state.version });
      this.applyState.set(null);
      this.open.set(false);
      return true;
    } catch (error) {
      this.applyState.set({ state: 'failed', error: toErrorResponse(error) });
      this.previewState.set({ state: 'idle' });
      return false;
    }
  }
}

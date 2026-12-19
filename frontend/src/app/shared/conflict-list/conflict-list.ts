import { Component, computed, input } from '@angular/core';
import { plural } from '../plural';

export interface ListedConflict {
  readonly kind: string;
  readonly message: string;
  readonly level: string;
}

export function isBlocking(conflict: { readonly level: string }): boolean {
  return conflict.level === 'error';
}

export function hasBlockingConflict(conflicts: readonly { readonly level: string }[]): boolean {
  return conflicts.some(isBlocking);
}

export type ConflictLevel = 'error' | 'warning';

export function levelByKey<T extends { readonly level: string }, K>(
  conflicts: readonly T[],
  keysOf: (conflict: T) => readonly K[],
): Map<K, ConflictLevel> {
  const levels = new Map<K, ConflictLevel>();
  for (const conflict of conflicts) {
    for (const key of keysOf(conflict)) {
      if (levels.get(key) !== 'error') {
        levels.set(key, isBlocking(conflict) ? 'error' : 'warning');
      }
    }
  }
  return levels;
}

export function keysAt<K>(levels: ReadonlyMap<K, ConflictLevel>, level: ConflictLevel): K[] {
  return [...levels].filter(([, keyLevel]) => keyLevel === level).map(([key]) => key);
}

export function conflictCount(
  conflicts: readonly { readonly level: string }[],
  prefix = '',
): string {
  const errors = conflicts.filter(isBlocking).length;
  const warnings = conflicts.length - errors;
  const counts = [
    errors > 0 || warnings === 0 ? plural(errors, `${prefix}conflict`) : '',
    warnings > 0 ? plural(warnings, `${prefix}warning`) : '',
  ];
  return counts.filter((count) => count !== '').join(' and ');
}

export interface ListedError {
  readonly message: string;
  readonly field_errors: readonly { readonly field: string; readonly message: string }[];
}

@Component({
  selector: 'app-conflict-list',
  styles: `
    .failure {
      background: #fff8f7;
      border: 1px solid #f2b8b5;
      border-radius: 8px;
      padding: 12px 14px;
      margin: 0 0 12px;
      color: #1a1c1e;
      line-height: 1.5;
    }
    .title {
      color: #ba1a1a;
      font-weight: 600;
    }
    .failure.warning {
      background: #fff8e1;
      border-color: #e6c35c;
    }
    .warning .title {
      color: #7a5900;
    }
    .more {
      margin: 0 0 12px;
      color: #44474e;
      font-size: 14px;
    }
  `,
  template: `
    @for (conflict of shownConflicts(); track $index) {
      @let blocking = isBlocking(conflict);
      <div class="failure" [class.warning]="!blocking" [attr.role]="blocking ? 'alert' : 'status'">
        <span class="title">
          @if (!blocking) {
            <span aria-hidden="true">⚠ </span>
          }
          {{ conflictTitles()[conflict.kind] ?? conflict.kind }}</span
        >:
        {{ conflict.message }}
      </div>
    }
    @if (hiddenCount() > 0) {
      <p class="more">and {{ hiddenCount() }} more</p>
    }
    @if (error(); as error) {
      <div class="failure" role="alert">
        <span class="title">{{ errorTitle() }}</span>: {{ error.message }}
        @for (fieldError of otherFieldErrors(); track $index) {
          <div>{{ fieldError.field }}: {{ fieldError.message }}</div>
        }
      </div>
    }
  `,
})
export class ConflictList {
  readonly conflicts = input<readonly ListedConflict[]>([]);
  readonly conflictTitles = input<Readonly<Record<string, string>>>({});
  readonly limit = input(Number.POSITIVE_INFINITY);
  readonly error = input<ListedError | null>(null);
  readonly errorTitle = input('Error');
  protected readonly isBlocking = isBlocking;
  protected readonly shownConflicts = computed(() => this.conflicts().slice(0, this.limit()));
  protected readonly otherFieldErrors = computed(() => {
    const error = this.error();
    return error === null
      ? []
      : error.field_errors.filter((fieldError) => fieldError.message !== error.message);
  });
  protected readonly hiddenCount = computed(
    () => this.conflicts().length - this.shownConflicts().length,
  );
}

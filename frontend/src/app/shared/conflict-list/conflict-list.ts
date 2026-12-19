import { Component, computed, input } from '@angular/core';

export interface ListedConflict {
  readonly kind: string;
  readonly message: string;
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
    .more {
      margin: 0 0 12px;
      color: #44474e;
      font-size: 14px;
    }
  `,
  template: `
    @for (conflict of shownConflicts(); track $index) {
      <div class="failure" role="alert">
        <span class="title">{{ conflictTitles()[conflict.kind] ?? conflict.kind }}</span>:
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

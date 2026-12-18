import { Component, input } from '@angular/core';
import { conflictTitles } from '../../data-access/gateways/conflicts-gateway';
import { type ErrorResponse } from '../../data-access/gateways/error-response';
import { type Conflict } from './schedule-editor-store';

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
  `,
  template: `
    @for (conflict of conflicts(); track $index) {
      <div class="failure" role="alert">
        <span class="title">{{ conflictTitles[conflict.kind] }}</span>: {{ conflict.message }}
      </div>
    }
    @if (error(); as error) {
      <div class="failure" role="alert">
        <span class="title">{{ errorTitle() }}</span>: {{ error.message }}
        @for (fieldError of error.field_errors; track $index) {
          <div>{{ fieldError.field }}: {{ fieldError.message }}</div>
        }
      </div>
    }
  `,
})
export class ConflictList {
  readonly conflicts = input<Conflict[]>([]);
  readonly error = input<ErrorResponse | null>(null);
  readonly errorTitle = input('Error');
  protected readonly conflictTitles = conflictTitles;
}

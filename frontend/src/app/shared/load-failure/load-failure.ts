import { Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';

@Component({
  selector: 'app-load-failure',
  imports: [MatButton],
  styles: `
    :host {
      display: block;
    }
    .load-failure {
      background: #ffdad6;
      color: #410002;
      border-radius: 8px;
      padding: 14px 18px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      align-items: center;
    }
    span {
      font-weight: 500;
    }
    button {
      margin-left: auto;
      background: #fff;
      --mat-button-outlined-outline-color: #93000a;
      --mat-button-outlined-label-text-color: #93000a;
    }
  `,
  template: `
    <div class="load-failure" role="alert">
      <span>{{ message() }}</span>
      <button matButton="outlined" type="button" (click)="retry.emit()">Try again</button>
    </div>
  `,
})
export class LoadFailure {
  readonly message = input.required<string>();
  readonly retry = output();
}

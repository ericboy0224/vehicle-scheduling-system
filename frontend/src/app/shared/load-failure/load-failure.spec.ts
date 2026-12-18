import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LoadFailure } from './load-failure';

@Component({
  imports: [LoadFailure],
  template: `<app-load-failure [message]="message()" (retry)="retries = retries + 1" />`,
})
class Host {
  readonly message = signal('The backend does not answer. The blocks cannot load.');
  retries = 0;
}

describe('LoadFailure', () => {
  it('should show the message as an alert and emit retry on Try again', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const alert = element.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain('The backend does not answer. The blocks cannot load.');
    const button = alert.querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('Try again');
    button.click();
    button.click();
    expect(fixture.componentInstance.retries).toBe(2);
    fixture.componentInstance.message.set('The timeline cannot load.');
    fixture.detectChanges();
    expect(alert.textContent).toContain('The timeline cannot load.');
  });
});

import { TestBed } from '@angular/core/testing';
import { ConflictList } from './conflict-list';

describe('ConflictList', () => {
  it('should not repeat a field error that says the same as the error', () => {
    const message = 'A path starts and ends at the yard or a platform, and B5 is a block.';
    const fixture = TestBed.createComponent(ConflictList);
    fixture.componentRef.setInput('error', {
      message,
      field_errors: [
        { field: 'service.path.0.node_id', message },
        { field: 'service.start_s', message: 'The start time is too late.' },
      ],
    });
    fixture.componentRef.setInput('errorTitle', 'The check failed');
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ').trim();
    expect(text).toBe(`The check failed: ${message} service.start_s: The start time is too late.`);
  });
});

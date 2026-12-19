import { TestBed } from '@angular/core/testing';
import {
  ConflictList,
  conflictCount,
  hasBlockingConflict,
  keysAt,
  levelByKey,
} from './conflict-list';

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

  it('should count conflicts and warnings apart', () => {
    const error = { level: 'error' };
    const warning = { level: 'warning' };
    expect(conflictCount([error, error])).toBe('2 conflicts');
    expect(conflictCount([warning])).toBe('1 warning');
    expect(conflictCount([error, warning], 'new ')).toBe('1 new conflict and 1 new warning');
    expect(conflictCount([])).toBe('0 conflicts');
    expect(hasBlockingConflict([warning])).toBe(false);
    expect(hasBlockingConflict([warning, error])).toBe(true);
  });

  it('should let an error win over a warning for one key', () => {
    const error = { level: 'error', ids: [1, 2] };
    const warning = { level: 'warning', ids: [2, 3] };
    const levels = levelByKey([error, warning], (conflict) => conflict.ids);
    expect([...levels]).toEqual([
      [1, 'error'],
      [2, 'error'],
      [3, 'warning'],
    ]);
    expect(levelByKey([warning, error], (conflict) => conflict.ids).get(2)).toBe('error');
    expect(keysAt(levels, 'warning')).toEqual([3]);
  });

  it('should show a warning row in yellow with a sign and the status role', () => {
    const fixture = TestBed.createComponent(ConflictList);
    fixture.componentRef.setInput('conflicts', [
      { kind: 'overlap', message: 'Two services overlap.', level: 'error' },
      { kind: 'yard_return', message: 'V2 ends the day at P3A.', level: 'warning' },
    ]);
    fixture.componentRef.setInput('conflictTitles', {
      overlap: 'Overlap conflict',
      yard_return: 'Yard return warning',
    });
    fixture.detectChanges();
    const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.failure'));
    expect(
      rows.map((row) => [
        row.classList.contains('warning'),
        row.getAttribute('role'),
        row.textContent?.replace(/\s+/g, ' ').trim(),
      ]),
    ).toEqual([
      [false, 'alert', 'Overlap conflict: Two services overlap.'],
      [true, 'status', '⚠ Yard return warning: V2 ends the day at P3A.'],
    ]);
  });
});

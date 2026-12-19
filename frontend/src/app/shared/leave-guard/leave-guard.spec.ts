import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import {
  type ActivatedRouteSnapshot,
  type GuardResult,
  type MaybeAsync,
  type RouterStateSnapshot,
} from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';
import { leaveGuard, type UnsavedPage } from './leave-guard';

describe('leaveGuard', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
  });

  function runGuard(unsavedCount: number, nextUrl = '/schedule-viewer'): MaybeAsync<GuardResult> {
    const page: UnsavedPage = { unsavedCount: signal(unsavedCount) };
    return TestBed.runInInjectionContext(() =>
      leaveGuard(
        page,
        {} as ActivatedRouteSnapshot,
        { url: '/schedule-editor?vehicle=V1' } as RouterStateSnapshot,
        { url: nextUrl } as RouterStateSnapshot,
      ),
    );
  }

  async function answer(
    name: string,
    result: MaybeAsync<GuardResult>,
    message = 'You have 2 unsaved changes. If you leave this page, they are lost.',
  ): Promise<unknown> {
    if (!isObservable(result)) {
      throw new Error('The guard did not ask.');
    }
    const answered = firstValueFrom(result);
    const dialog = await vi.waitFor(() => {
      const container = document.querySelector('mat-dialog-container');
      expect(container?.textContent?.replace(/\s+/g, ' ')).toContain(message);
      return container as Element;
    });
    const button = Array.from(dialog.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === name,
    );
    button?.click();
    return answered;
  }

  it('should let the user leave when no unsaved changes exist', () => {
    expect(runGuard(0)).toBe(true);
  });

  it('should let a query change pass on the same page', () => {
    expect(runGuard(2, '/schedule-editor?vehicle=V2')).toBe(true);
  });

  it('should keep the user on the page when the user selects Stay', async () => {
    expect(await answer('Stay', runGuard(2))).toBe(false);
  });

  it('should say that one unsaved change is lost', async () => {
    expect(
      await answer(
        'Stay',
        runGuard(1),
        'You have 1 unsaved change. If you leave this page, it is lost.',
      ),
    ).toBe(false);
  });

  it('should let the user leave when the user selects Leave', async () => {
    expect(await answer('Leave', runGuard(2))).toBe(true);
  });
});

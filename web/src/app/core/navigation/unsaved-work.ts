import { DestroyRef, Signal, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { distinctUntilChanged, map } from 'rxjs';
import { LeavePrompt } from './leave-prompt';

export { LeavePrompt };

/** True while the form has been changed and not yet saved or reset. Call it where the form is created (an injection context). */
export function dirtyOf(form: AbstractControl): Signal<boolean> {
  return toSignal(form.events.pipe(map(() => form.dirty), distinctUntilChanged()), { initialValue: form.dirty });
}

/**
 * Guards a screen's unsaved work. Returns the screen's `canLeave`: true to leave straight away when nothing is unsaved, otherwise
 * it asks "Leave this page?" and answers what the person chose. While something is unsaved the browser also asks before the tab is
 * closed or reloaded (and not otherwise). Call it where the screen is created (an injection context):
 *
 *     protected readonly unsaved = dirtyOf(this.form);
 *     readonly canLeave = protectUnsavedWork(this.unsaved);
 *
 * and put `canDeactivate: [leaveGuard]` on its route. After a save, make the screen clean again (`form.markAsPristine()`) before it
 * navigates, so saving never asks.
 */
export function protectUnsavedWork(unsaved: Signal<boolean>): () => boolean | Promise<boolean> {
  const prompt = inject(LeavePrompt);
  inject(DestroyRef).onDestroy(prompt.register(unsaved));

  effect((onCleanup) => {
    if (!unsaved()) return;
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      // Some browsers only show their question when a value is set.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    onCleanup(() => window.removeEventListener('beforeunload', warn));
  });

  return () => (!unsaved() ? true : prompt.ask());
}

import { Injectable, computed, signal } from '@angular/core';

/**
 * The one "Leave this page?" question. A screen with unsaved work calls `ask()` and waits; the host in the app root shows the
 * question as a dialog and answers it. Asking again while the question shows returns the same answer.
 */
@Injectable({ providedIn: 'root' })
export class LeavePrompt {
  private readonly waiting = signal<{ readonly answer: Promise<boolean>; readonly settle: (leave: boolean) => void } | null>(null);

  private allowedUntil = 0;

  /**
   * The session ended while a screen had unsaved work: the typed work is already kept as a draft, so the move to sign-in must not
   * stop to ask. Allows the next leave for a few seconds.
   */
  allowNextLeave(): void {
    this.allowedUntil = Date.now() + 5000;
  }

  /** True once after `allowNextLeave`, then false. */
  consumeAllowance(): boolean {
    const allowed = Date.now() < this.allowedUntil;
    this.allowedUntil = 0;
    return allowed;
  }

  /** True while the question is on screen. */
  readonly open = computed(() => this.waiting() !== null);

  /** Resolves true when the person chose to leave without saving, false when they chose to stay. */
  ask(): Promise<boolean> {
    const current = this.waiting();
    if (current) return current.answer;
    let settle: (leave: boolean) => void = () => undefined;
    const answer = new Promise<boolean>((resolve) => (settle = resolve));
    this.waiting.set({ answer, settle });
    return answer;
  }

  /** The person's answer; closes the question. */
  answer(leave: boolean): void {
    const current = this.waiting();
    this.waiting.set(null);
    current?.settle(leave);
  }
}

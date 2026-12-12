import { Injectable, Signal, computed, signal } from '@angular/core';

type LeaveReason = 'leave' | 'sign-out';

/**
 * The one "Leave this page?" question. A screen with unsaved work calls `ask()` and waits; the host in the app root shows the
 * question as a dialog and answers it. Asking again while the question shows returns the same answer.
 */
@Injectable({ providedIn: 'root' })
export class LeavePrompt {
  private readonly waiting = signal<{
    readonly reason: LeaveReason;
    readonly answer: Promise<boolean>;
    readonly settle: (leave: boolean) => void;
  } | null>(null);
  private readonly screens = new Set<Signal<boolean>>();

  register(unsaved: Signal<boolean>): () => void {
    this.screens.add(unsaved);
    return () => this.screens.delete(unsaved);
  }

  confirmSignOut(): boolean | Promise<boolean> {
    return [...this.screens].some((unsaved) => unsaved()) ? this.ask('sign-out') : true;
  }

  /** True while the question is on screen. */
  readonly open = computed(() => this.waiting() !== null);
  readonly reason = computed(() => this.waiting()?.reason);

  /** Resolves true when the person chose to leave without saving, false when they chose to stay. */
  ask(reason: LeaveReason = 'leave'): Promise<boolean> {
    const current = this.waiting();
    if (current) return current.answer;
    let settle: (leave: boolean) => void = () => undefined;
    const answer = new Promise<boolean>((resolve) => (settle = resolve));
    this.waiting.set({ reason, answer, settle });
    return answer;
  }

  /** The person's answer; closes the question. */
  answer(leave: boolean): void {
    const current = this.waiting();
    this.waiting.set(null);
    current?.settle(leave);
  }
}

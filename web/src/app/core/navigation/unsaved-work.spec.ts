import { Component, ChangeDetectionStrategy, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { leaveGuard } from './leave-guard';
import { LeavePrompt, dirtyOf, protectUnsavedWork } from './unsaved-work';

describe('LeavePrompt', () => {
  afterEach(() => vi.useRealTimers());

  it('asks once, and answers every asker the same', async () => {
    const prompt = TestBed.inject(LeavePrompt);

    const first = prompt.ask();
    const second = prompt.ask();
    expect(prompt.open()).toBe(true);
    prompt.answer(true);

    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(prompt.open()).toBe(false);
  });

  it('answers a person who chose to stay with false', async () => {
    const prompt = TestBed.inject(LeavePrompt);

    const asked = prompt.ask();
    prompt.answer(false);

    expect(await asked).toBe(false);
  });

  it('lets the next leave through once after the session ended, then asks again', () => {
    const prompt = TestBed.inject(LeavePrompt);

    prompt.allowNextLeave();

    expect(prompt.consumeAllowance()).toBe(true);
    expect(prompt.consumeAllowance()).toBe(false);
  });

  it('stops allowing a leave after a few seconds', () => {
    vi.useFakeTimers();
    const prompt = TestBed.inject(LeavePrompt);
    prompt.allowNextLeave();

    vi.advanceTimersByTime(6000);

    expect(prompt.consumeAllowance()).toBe(false);
  });
});

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Screen {
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true }) });
  readonly unsaved = dirtyOf(this.form);
  readonly canLeave = protectUnsavedWork(this.unsaved);
}

describe('protectUnsavedWork', () => {
  const dispatchUnload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  async function open() {
    const fixture = TestBed.createComponent(Screen);
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, screen: fixture.componentInstance, prompt: TestBed.inject(LeavePrompt) };
  }

  it('lets a person leave a screen with nothing typed without asking', async () => {
    const { screen, prompt } = await open();

    expect(screen.canLeave()).toBe(true);
    expect(prompt.open()).toBe(false);
  });

  it('asks "Leave this page?" once something is typed, and waits for the answer', async () => {
    const { fixture, screen, prompt } = await open();
    screen.form.controls.name.setValue('Tower B');
    screen.form.markAsDirty();
    fixture.detectChanges();

    const answer = screen.canLeave() as Promise<boolean>;
    expect(prompt.open()).toBe(true);
    prompt.answer(false);

    expect(await answer).toBe(false);
  });

  it('never asks after a save, once the form is clean again', async () => {
    const { fixture, screen } = await open();
    screen.form.markAsDirty();
    fixture.detectChanges();
    screen.form.markAsPristine();
    fixture.detectChanges();

    expect(screen.canLeave()).toBe(true);
  });

  it('does not stop the move to sign-in when the session ended with work typed, because the draft is kept', async () => {
    const { fixture, screen, prompt } = await open();
    screen.form.markAsDirty();
    fixture.detectChanges();

    prompt.allowNextLeave();

    expect(screen.canLeave()).toBe(true);
  });

  it('warns before the tab is closed or reloaded only while something is unsaved', async () => {
    const { fixture, screen } = await open();
    expect(dispatchUnload()).toBe(false);

    screen.form.markAsDirty();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dispatchUnload()).toBe(true);

    screen.form.markAsPristine();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dispatchUnload()).toBe(false);
  });

  it('stops warning when the screen goes away', async () => {
    const { fixture, screen } = await open();
    screen.form.markAsDirty();
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.destroy();

    expect(dispatchUnload()).toBe(false);
  });
});

describe('leaveGuard', () => {
  it('asks the screen whether it may be left', () => {
    const screen = { canLeave: vi.fn(() => false) };

    const allowed = runInInjectionContext(TestBed.inject(Injector), () =>
      leaveGuard(screen, null as never, null as never, null as never),
    );

    expect(allowed).toBe(false);
    expect(screen.canLeave).toHaveBeenCalledOnce();
  });
});

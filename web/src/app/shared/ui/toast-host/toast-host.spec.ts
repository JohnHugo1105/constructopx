import { TestBed } from '@angular/core/testing';
import { ToastService } from '../../../core/notifications/toast-service';
import { ToastHost } from './toast-host';

async function open() {
  const fixture = TestBed.createComponent(ToastHost);
  const toasts = TestBed.inject(ToastService);
  fixture.detectChanges();
  const draw = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { root: fixture.nativeElement as HTMLElement, toasts, draw };
}

describe('ToastHost', () => {
  afterEach(() => vi.useRealTimers());

  it('is always on the page, so a screen reader hears each message as it arrives', async () => {
    const { root } = await open();

    expect(root.querySelector('[role="status"][aria-live="polite"]')).not.toBeNull();
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('announces a confirmation politely and an error at once', async () => {
    const { root, toasts, draw } = await open();

    toasts.success('Project saved.');
    toasts.error('Could not save the project.');
    await draw();

    expect(root.querySelector('[role="status"]')!.textContent).toContain('Project saved.');
    expect(root.querySelector('[role="status"]')!.textContent).not.toContain('Could not save');
    expect(root.querySelector('[role="alert"]')!.textContent).toContain('Could not save the project.');
    expect(root.querySelector('[role="alert"]')!.textContent).not.toContain('Project saved.');
  });

  it('puts an information message with the polite ones', async () => {
    const { root, toasts, draw } = await open();

    toasts.info('Your changes are being saved.');
    await draw();

    expect(root.querySelector('[role="status"]')!.textContent).toContain('Your changes are being saved.');
  });

  it('removes a message when the person dismisses it', async () => {
    const { root, toasts, draw } = await open();
    toasts.success('Project saved.');
    await draw();

    root.querySelector<HTMLButtonElement>('button[aria-label="Dismiss message"]')!.click();
    await draw();

    expect(root.querySelector('.toast')).toBeNull();
  });

  it('removes a message by itself after a while', async () => {
    vi.useFakeTimers();
    const { root, toasts, draw } = await open();
    toasts.success('Project saved.');
    await draw();
    expect(root.querySelector('.toast')).not.toBeNull();

    vi.advanceTimersByTime(5001);
    await draw();

    expect(root.querySelector('.toast')).toBeNull();
  });
});

import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Dialog } from './dialog';

@Component({
  imports: [Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="opener" type="button" (click)="shown.set(true)">Open</button>
    @if (shown()) {
      <app-dialog
        title="Add a note"
        [hasChanges]="typed()"
        [locked]="locked()"
        (closed)="shown.set(false); closedCount.set(closedCount() + 1)"
      >
        <input id="first" data-autofocus />
        <div dialogActions>
          <button type="button" id="save">Save note</button>
        </div>
      </app-dialog>
    }
  `,
})
class Host {
  readonly shown = signal(false);
  readonly typed = signal(false);
  readonly locked = signal(false);
  readonly closedCount = signal(0);
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
}

async function open() {
  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  const root = fixture.nativeElement as HTMLElement;
  const opener = root.querySelector<HTMLButtonElement>('#opener')!;
  opener.focus();
  opener.click();
  await settle(fixture);
  return { fixture, root, opener, host: fixture.componentInstance };
}

const dialogOf = (root: HTMLElement) => root.querySelector<HTMLDialogElement>('dialog');
const press = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('dialog button'))
    .find((button) => button.textContent?.trim() === name || button.getAttribute('aria-label') === name)!
    .click();
const question = (root: HTMLElement) => root.querySelector('.dialog__discard');

describe('Dialog', () => {
  it('opens modally, names itself by its title and puts focus on the field marked for it', async () => {
    const { root } = await open();

    const dialog = dialogOf(root)!;
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute('aria-labelledby')).toBe(dialog.querySelector('h2')!.id);
    expect(document.activeElement?.id).toBe('first');
  });

  it('closes at once, and returns focus to the opener, when nothing has been typed', async () => {
    const { fixture, root, host, opener } = await open();

    press(root, 'Close');
    await settle(fixture);

    expect(dialogOf(root)).toBeNull();
    expect(host.closedCount()).toBe(1);
    expect(document.activeElement).toBe(opener);
  });

  it('asks "Discard what you typed?" instead of closing when something is typed, with Keep editing in focus', async () => {
    const { fixture, root, host } = await open();
    host.typed.set(true);
    await settle(fixture);

    press(root, 'Close');
    await settle(fixture);

    expect(dialogOf(root)!.open).toBe(true);
    expect(host.closedCount()).toBe(0);
    expect(question(root)!.textContent).toContain('Discard what you typed?');
    expect(document.activeElement?.textContent?.trim()).toBe('Keep editing');
    // The form stays mounted under the question, so nothing typed is lost.
    expect(root.querySelector('#first')).not.toBeNull();
  });

  it('goes back to the form on Keep editing, and closes only on Discard', async () => {
    const { fixture, root, host } = await open();
    host.typed.set(true);
    await settle(fixture);

    press(root, 'Close');
    await settle(fixture);
    press(root, 'Keep editing');
    await settle(fixture);
    expect(question(root)).toBeNull();
    expect(dialogOf(root)!.open).toBe(true);

    press(root, 'Close');
    await settle(fixture);
    press(root, 'Discard');
    await settle(fixture);
    expect(dialogOf(root)).toBeNull();
    expect(host.closedCount()).toBe(1);
  });

  it('treats Escape as a request to close, and Escape on the question as Keep editing', async () => {
    const { fixture, root, host } = await open();
    host.typed.set(true);
    await settle(fixture);

    dialogOf(root)!.dispatchEvent(new Event('cancel', { cancelable: true }));
    await settle(fixture);
    expect(question(root)).not.toBeNull();

    dialogOf(root)!.dispatchEvent(new Event('cancel', { cancelable: true }));
    await settle(fixture);
    expect(question(root)).toBeNull();
    expect(host.closedCount()).toBe(0);
  });

  it('asks before closing on a tap outside, but not when the tap lands inside the panel', async () => {
    const { fixture, root, host } = await open();
    host.typed.set(true);
    await settle(fixture);

    root.querySelector<HTMLElement>('.dialog__panel')!.click();
    await settle(fixture);
    expect(question(root)).toBeNull();

    dialogOf(root)!.click();
    await settle(fixture);
    expect(question(root)).not.toBeNull();
  });

  it('cannot be dismissed while a request is running', async () => {
    const { fixture, root, host } = await open();
    host.typed.set(true);
    host.locked.set(true);
    await settle(fixture);

    press(root, 'Close');
    await settle(fixture);

    expect(question(root)).toBeNull();
    expect(dialogOf(root)!.open).toBe(true);
    expect(host.closedCount()).toBe(0);
  });
});

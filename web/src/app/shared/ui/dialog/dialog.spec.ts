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
        [title]="title()"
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
  readonly title = signal('Add a note');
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

  it('keeps the keyboard in the field while a button of a question is pressed, so no message moves the button away', async () => {
    const { fixture, root, host } = await open();
    const pressSave = () => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      root.querySelector('#save')!.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(pressSave()).toBe(false);
    host.title.set('Void this note?');
    await settle(fixture);
    expect(pressSave()).toBe(true);
    root.querySelector('#save')!.setAttribute('type', 'submit');
    expect(pressSave()).toBe(false);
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

/** A form that reads its choices first, and one that starts with a group of radio buttons. */
@Component({
  imports: [Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog title="Record payment">
      @if (kind() === 'loading') {
        <p>Loading the claim</p>
      } @else if (kind() === 'form') {
        <button type="button" id="help">What is this?</button>
        <input id="amount" />
      } @else if (kind() === 'refused') {
        <button type="button" id="again">Try again</button>
      } @else {
        <label><input type="radio" name="method" id="cash" /> Cash</label>
        <label><input type="radio" name="method" id="cheque" checked /> Cheque</label>
        <label><input type="radio" name="other" id="other" checked /> Something else</label>
      }
      <div dialogActions>
        <button type="button" id="cancel">Cancel</button>
      </div>
    </app-dialog>
  `,
})
class FormHost {
  readonly kind = signal<'loading' | 'form' | 'refused' | 'choices'>('loading');
}

describe('Dialog, where the keyboard starts', () => {
  async function show(kind: 'loading' | 'choices') {
    const fixture = TestBed.createComponent(FormHost);
    fixture.componentInstance.kind.set(kind);
    await settle(fixture);
    return { fixture, kind: fixture.componentInstance.kind, focused: () => document.activeElement?.id };
  }

  it('moves to the first field once a form that was still loading arrives', async () => {
    const { fixture, kind, focused } = await show('loading');
    expect(focused()).toBe('cancel');

    kind.set('form');
    await settle(fixture);

    expect(focused()).toBe('amount');
  });

  it('leaves the keyboard where the person moved it while the form was loading', async () => {
    const { fixture, kind } = await show('loading');
    const close = fixture.nativeElement.querySelector('[aria-label="Close"]') as HTMLElement;
    close.focus();

    kind.set('form');
    await settle(fixture);

    expect(document.activeElement).toBe(close);
  });

  it('does not jump to a button when the form could not be read', async () => {
    const { fixture, kind, focused } = await show('loading');

    kind.set('refused');
    await settle(fixture);

    expect(focused()).toBe('cancel');
  });

  it('starts on the chosen answer of a question, not on its first', async () => {
    const { focused } = await show('choices');

    expect(focused()).toBe('cheque');
  });
});

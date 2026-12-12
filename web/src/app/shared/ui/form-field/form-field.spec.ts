import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Control } from './control';
import { FormField } from './form-field';

@Component({
  imports: [FormField, Control, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-form-field label="Project name" hint="As the client knows it." [control]="name" requiredMessage="Give the project a name.">
      <input appControl [formControl]="name" />
    </app-form-field>
    <app-form-field label="Day" [control]="day">
      <input appControl type="date" [formControl]="day" />
    </app-form-field>
    <app-form-field label="Notes" [optional]="true" [control]="notes">
      <textarea appControl [formControl]="notes"></textarea>
    </app-form-field>
  `,
})
class Host {
  readonly name = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  readonly notes = new FormControl('', { nonNullable: true });
  readonly day = new FormControl('2026-12-12', { nonNullable: true });
}

async function open() {
  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('FormField', () => {
  it('writes a date out under a date input, with its weekday, and points the input at it', async () => {
    const { fixture, root, host } = await open();

    const input = root.querySelector<HTMLInputElement>('input[type="date"]')!;
    const hint = root.querySelector<HTMLElement>('.date-hint')!;
    expect(hint.textContent).toBe('Sat, 12 Dec 2026');
    expect(input.getAttribute('aria-describedby')).toContain(hint.id);

    host.day.setValue('2026-12-25');
    await settle(fixture);
    expect(hint.textContent).toBe('Fri, 25 Dec 2026');

    host.day.setValue('');
    await settle(fixture);
    expect(hint.textContent).toBe('');
  });

  it('ties the label, the hint and the control together for a screen reader', async () => {
    const { root } = await open();

    const input = root.querySelector('input')!;
    const label = root.querySelector('label')!;
    expect(label.getAttribute('for')).toBe(input.id);
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(root.querySelector('.field__hint')!.id);
    expect(input.getAttribute('aria-invalid')).toBeNull();
  });

  it('marks an optional field in words, and does not call it required', async () => {
    const { root } = await open();

    expect(root.querySelectorAll('label')[2]!.textContent).toContain('(optional)');
    expect(root.querySelector('textarea')!.getAttribute('aria-required')).toBeNull();
  });

  it('shows no error until the person has left the field', async () => {
    const { fixture, root } = await open();

    expect(root.querySelector('.field__error')).toBeNull();

    root.querySelector('input')!.dispatchEvent(new Event('blur'));
    await settle(fixture);

    expect(root.querySelector('.field__error')!.textContent).toContain('Give the project a name.');
  });

  it('flags the control invalid and points it at the error, then clears both once it is fixed', async () => {
    const { fixture, root, host } = await open();
    host.name.markAsTouched();
    await settle(fixture);

    const input = root.querySelector('input')!;
    const error = root.querySelector<HTMLElement>('.field__error')!;
    expect(error.getAttribute('role')).toBe('alert');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain(error.id);

    host.name.setValue('Tower B');
    await settle(fixture);

    expect(root.querySelector('.field__error')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBeNull();
  });

  it('shows a message from the server on the field it belongs to', async () => {
    const { fixture, root, host } = await open();

    host.name.setValue('Tower B');
    host.name.setErrors({ server: 'A project with this name already exists.' });
    host.name.markAsTouched();
    await settle(fixture);

    expect(root.querySelector('.field__error')!.textContent).toContain('A project with this name already exists.');
  });
});

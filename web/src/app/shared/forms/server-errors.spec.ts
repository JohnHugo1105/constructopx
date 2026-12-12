import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { describeControlErrors } from './validation-messages';
import { applyServerErrors, injectFocusFirstInvalid, setServerError } from './server-errors';

const formOf = () =>
  new FormGroup({
    name: new FormControl(''),
    contractPrice: new FormControl(''),
  });

describe('applyServerErrors', () => {
  it('puts each message on its field, touched so it shows', () => {
    const form = formOf();

    const left = applyServerErrors(form, { errors: { name: ['A project with this name already exists.'] } });

    expect(left).toEqual([]);
    expect(form.controls.name.errors).toEqual({ server: 'A project with this name already exists.' });
    expect(form.controls.name.touched).toBe(true);
  });

  it('joins several messages for one field into one sentence run', () => {
    const form = formOf();

    applyServerErrors(form, { errors: { name: ['Too short.', 'Use letters.'] } });

    expect(form.controls.name.errors).toEqual({ server: 'Too short. Use letters.' });
  });

  it('follows an alias for a field the form names differently', () => {
    const form = formOf();

    applyServerErrors(form, { errors: { contractPriceMinor: ['Must be positive.'] } }, { contractPriceMinor: 'contractPrice' });

    expect(form.controls.contractPrice.errors).toEqual({ server: 'Must be positive.' });
  });

  it('hands back the messages that belong to no field here, so the page can still show them', () => {
    const form = formOf();

    const left = applyServerErrors(form, { errors: { somethingElse: ['Try again later.'] } });

    expect(left).toEqual(['Try again later.']);
  });

  it('clears a server message when the person changes the field', () => {
    const form = formOf();
    applyServerErrors(form, { errors: { name: ['Taken.'] } });

    form.controls.name.setValue('Tower B');

    expect(form.controls.name.errors).toBeNull();
  });

  it('sets one message on one control', () => {
    const control = new FormControl('');

    setServerError(control, 'Choose another name.');

    expect(control.errors).toEqual({ server: 'Choose another name.' });
    expect(control.touched).toBe(true);
  });
});

describe('describeControlErrors', () => {
  it('prefers what the server or a custom rule said over the generic wording', () => {
    expect(describeControlErrors({ required: true, server: 'Taken.' }, 'Name')).toBe('Taken.');
    expect(describeControlErrors({ required: true, message: 'Pick a date.' }, 'Date')).toBe('Pick a date.');
  });

  it('says what to enter, using the field label or the supplied wording', () => {
    expect(describeControlErrors({ required: true }, 'Project name')).toBe('Enter project name.');
    expect(describeControlErrors({ required: true }, 'Project name', 'Give the project a name.')).toBe(
      'Give the project a name.',
    );
  });

  it('explains length, range, format and email problems in plain words', () => {
    expect(describeControlErrors({ maxlength: { requiredLength: 20, actualLength: 30 } }, 'Name')).toBe(
      'Name can be at most 20 characters.',
    );
    expect(describeControlErrors({ minlength: { requiredLength: 3, actualLength: 1 } }, 'Name')).toBe(
      'Name needs at least 3 characters.',
    );
    expect(describeControlErrors({ min: { min: 1, actual: 0 } }, 'Quantity')).toBe('Enter quantity of 1 or more.');
    expect(describeControlErrors({ max: { max: 9, actual: 10 } }, 'Quantity')).toBe('Enter quantity of 9 or less.');
    expect(describeControlErrors({ email: true }, 'Email')).toBe('Enter an email address like name@company.com.');
    expect(describeControlErrors({ pattern: {} }, 'Phone')).toBe('Check phone and try again.');
  });

  it('says nothing when the control is valid, and still says something for an unknown problem', () => {
    expect(describeControlErrors(null, 'Name')).toBeNull();
    expect(describeControlErrors({ odd: true }, 'Name')).toBe('Check name and try again.');
  });
});

describe('injectFocusFirstInvalid', () => {
  it('moves the keyboard to the first field marked invalid once the view has drawn', async () => {
    @Component({
      changeDetection: ChangeDetectionStrategy.OnPush,
      template: `
        <form #form>
          <input id="fine" />
          <input id="bad" aria-invalid="true" />
          <input id="worse" aria-invalid="true" />
        </form>
      `,
    })
    class Probe {
      readonly focusInvalid = injectFocusFirstInvalid();
    }
    const fixture = TestBed.createComponent(Probe);
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);

    fixture.componentInstance.focusInvalid(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement?.id).toBe('bad');
    fixture.nativeElement.remove();
  });

  it('does nothing without a form to look in', () => {
    @Component({ changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
    class Probe {
      readonly focusInvalid = injectFocusFirstInvalid();
    }
    const fixture = TestBed.createComponent(Probe);

    expect(() => fixture.componentInstance.focusInvalid(null)).not.toThrow();
  });
});

import { FormControl } from '@angular/forms';
import { numberBetween } from './validators';

describe('numberBetween', () => {
  const rule = numberBetween(0, 100, 'Enter a VAT rate between 0% and 100%.');
  const check = (value: unknown) => rule(new FormControl(value));

  it('accepts a number inside the limits, including both ends', () => {
    expect(check(0)).toBeNull();
    expect(check(12)).toBeNull();
    expect(check(100)).toBeNull();
  });

  it('answers with the message written for the person when a number is outside', () => {
    expect(check(-0.01)).toEqual({ message: 'Enter a VAT rate between 0% and 100%.' });
    expect(check(100.01)).toEqual({ message: 'Enter a VAT rate between 0% and 100%.' });
  });

  it('leaves an empty field to the required rule', () => {
    expect(check(null)).toBeNull();
    expect(check('')).toBeNull();
    expect(check(undefined)).toBeNull();
  });

  it('rejects something that is not a number', () => {
    expect(check('12')).toEqual({ message: 'Enter a VAT rate between 0% and 100%.' });
  });
});

import { formatBps, formatBpsInput, formatBpsWhole, parsePercentInput } from './percent';

describe('percent and basis points', () => {
  it('reads a typed percent as basis points', () => {
    expect(parsePercentInput('12')).toBe(1200);
    expect(parsePercentInput('12.5')).toBe(1250);
    expect(parsePercentInput('12.5%')).toBe(1250);
    expect(parsePercentInput('125')).toBe(12500);
    expect(parsePercentInput('0')).toBe(0);
    expect(parsePercentInput('0.01')).toBe(1);
  });

  it('rejects what is not a percent', () => {
    expect(parsePercentInput('')).toBeNull();
    expect(parsePercentInput('twelve')).toBeNull();
    expect(parsePercentInput('12.345')).toBeNull();
    expect(parsePercentInput('-3')).toBeNull();
  });

  it('rounds to a whole percent, and never calls started work 0% or unfinished work 100%', () => {
    expect(formatBpsWhole(3325)).toBe('33%');
    expect(formatBpsWhole(3350)).toBe('34%');
    expect(formatBpsWhole(0)).toBe('0%');
    expect(formatBpsWhole(1)).toBe('under 1%');
    expect(formatBpsWhole(9999)).toBe('99%');
    expect(formatBpsWhole(10_000)).toBe('100%');
    expect(formatBpsWhole(11_800)).toBe('118%');
  });

  it('writes basis points as a percent without trailing zeros', () => {
    expect(formatBps(1200)).toBe('12%');
    expect(formatBps(1250)).toBe('12.5%');
    expect(formatBps(12500)).toBe('125%');
    expect(formatBpsInput(1250)).toBe('12.5');
  });
});

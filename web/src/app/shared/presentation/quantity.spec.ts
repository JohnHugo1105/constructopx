import { formatQuantity } from './quantity';

describe('formatQuantity', () => {
  it('groups thousands and drops trailing zeros', () => {
    expect(formatQuantity(2000)).toBe('2,000');
    expect(formatQuantity(30000)).toBe('30,000');
    expect(formatQuantity(14)).toBe('14');
    expect(formatQuantity(2.5)).toBe('2.5');
  });

  it('keeps up to four decimals and no more', () => {
    expect(formatQuantity(123.4567)).toBe('123.4567');
    expect(formatQuantity(1234.56789)).toBe('1,234.5679');
  });
});

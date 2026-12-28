import { describeTotals, voidedSwitch } from './list-totals';
import { pageWithTotals } from './testing/costing-fixtures';

const words = { one: 'cost', many: 'costs', filtered: false, withVoided: false };
const totals = { netMinor: 1_000_000, vatMinor: 120_000, grossMinor: 1_120_000 };

describe('describeTotals', () => {
  it('says how many and how much in one line, with the VAT split one line further', () => {
    const described = describeTotals(pageWithTotals([], totals, 13), 'PHP', words)!;

    expect(described.sentence).toBe('13 costs, ₱11,200.00 with VAT');
    expect(described.detail).toBe('₱10,000.00 before VAT and ₱1,200.00 VAT.');
    expect(describeTotals(pageWithTotals([], totals, 1), 'PHP', words)!.sentence).toContain(
      '1 cost,',
    );
  });

  it('counts voided rows by themselves while they are listed, because the total leaves them out', () => {
    // The server's count is of every row listed: 6, of which 2 are voided.
    const listed = pageWithTotals([], totals, 6, 2);
    const shown = describeTotals(listed, 'PHP', { ...words, withVoided: true })!;

    expect(shown.sentence).toBe('4 costs, ₱11,200.00 with VAT, and 2 voided');
    expect(shown.detail).toContain('Voided ones are not counted.');

    const hidden = describeTotals(pageWithTotals([], totals, 4, 2), 'PHP', words)!;
    expect(hidden.sentence).toBe('4 costs, ₱11,200.00 with VAT');
    expect(hidden.detail).not.toContain('Voided');
  });

  it('says the total is of what matches', () => {
    const many = describeTotals(pageWithTotals([], totals, 4), 'PHP', {
      ...words,
      filtered: true,
    })!;
    expect(many.sentence).toBe('4 costs match, ₱11,200.00 with VAT');
    const one = describeTotals(pageWithTotals([], totals, 1), 'PHP', { ...words, filtered: true })!;
    expect(one.sentence).toBe('1 cost matches, ₱11,200.00 with VAT');
  });

  it('says nothing before the totals are here, and nothing of a list with nothing in it', () => {
    expect(describeTotals(undefined, 'PHP', words)).toBeNull();
    expect(describeTotals(pageWithTotals([], totals, 0, 2), 'PHP', words)).toBeNull();
  });
});

describe('voidedSwitch', () => {
  it('offers the voided rows by their number, and puts them away again', () => {
    expect(voidedSwitch(3, false, words)).toBe('Show 3 voided costs');
    expect(voidedSwitch(1, false, words)).toBe('Show 1 voided cost');
    expect(voidedSwitch(3, true, words)).toBe('Hide voided costs');
    expect(voidedSwitch(1, true, words)).toBe('Hide voided cost');
  });

  it('is not there while nothing is voided', () => {
    expect(voidedSwitch(0, false, words)).toBe('');
    expect(voidedSwitch(0, true, words)).toBe('');
  });
});

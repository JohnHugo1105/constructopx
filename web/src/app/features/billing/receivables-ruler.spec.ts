import { projectBilling } from './billing.fixtures';
import { contractRuler, owedSentence, receivablesRuler } from './receivables-ruler';

const drawn = (ruler: ReturnType<typeof receivablesRuler>) =>
  ruler.parts.map((part) => [part.name, part.text]);

describe('receivablesRuler', () => {
  it('lays what is received, late, due later and kept back end to end', () => {
    const ruler = receivablesRuler(
      {
        collectedMinor: 100_000_000,
        outstandingMinor: 394_000_000,
        overdueMinor: 97_600_000,
        retentionHeldMinor: 56_000_000,
      },
      'PHP',
    );

    expect(drawn(ruler)).toEqual([
      ['Received', '₱1M'],
      ['Late', '₱976K'],
      ['Due later', '₱2.96M'],
      ['Kept as retention', '₱560K'],
    ]);
    expect(ruler.max).toBe(550_000_000);
    // Said in full for people who hear it.
    expect(ruler.label).toContain('Due later ₱2,964,000.00');
  });

  it('leaves out a part with nothing in it', () => {
    const ruler = receivablesRuler(
      { outstandingMinor: 5_000, overdueMinor: 5_000, retentionHeldMinor: 0 },
      'PHP',
    );

    expect(drawn(ruler)).toEqual([['Late', '₱50']]);
  });
});

describe('contractRuler', () => {
  it('runs to the contract price, with the tax withheld and what is not billed yet', () => {
    const ruler = contractRuler(projectBilling({ taxWithheldMinor: 4_000_000 }), 'PHP');

    expect(drawn(ruler)).toEqual([
      ['Received', '₱1M'],
      ['Late', '₱976K'],
      ['Kept as retention', '₱224K'],
      ['Tax withheld', '₱40K'],
      ['Not billed yet', '₱8.96M'],
    ]);
    expect(ruler.max).toBe(1_120_000_000);
  });

  it('says how much is not billed yet with the server’s figure, not with what the bar leaves', () => {
    const withAdvance = contractRuler(
      projectBilling({ collectedMinor: 268_000_000, remainingToBillMinor: 896_000_000 }),
      'PHP',
    );
    const open = withAdvance.parts.at(-1)!;

    expect(open.text).toBe('₱8.96M');
    expect(open.length).toBe(1_120_000_000 - 268_000_000 - 97_600_000 - 22_400_000);
  });
});

describe('owedSentence', () => {
  const said = (outstandingMinor: number, overdueMinor: number) =>
    owedSentence({ outstandingMinor, overdueMinor }, 'PHP');

  it('says what is still owed and how much of it is late', () => {
    expect(said(394_000_000, 97_600_000)).toBe(
      '₱3,940,000.00 still to collect, ₱976,000.00 of it late',
    );
    expect(said(97_600_000, 97_600_000)).toBe('₱976,000.00 still to collect, all of it late');
    expect(said(97_600_000, 0)).toBe('₱976,000.00 still to collect');
    expect(said(0, 0)).toBe('Every issued bill is paid');
  });
});

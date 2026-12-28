import { billSum, workWords } from './bill-sum';
import { WITH_ADVANCE, advanceBill, bill, issuedBill } from './billing.fixtures';

const lines = (steps: ReturnType<typeof billSum>) =>
  steps.map((step) => [step.kind, step.name, step.text]);

describe('billSum', () => {
  it('goes from the work to what the client pays, leaving out what is nothing', () => {
    expect(lines(billSum(bill(), 'PHP'))).toEqual([
      ['whole', 'Work in this bill', '₱3,360,000.00'],
      ['less', 'Retention', '-₱336,000.00'],
      ['less', 'Tax withheld', '-₱60,000.00'],
      ['whole', 'The client pays', '₱2,964,000.00'],
    ]);
  });

  it('adds the VAT withheld and the down payment recovered when there are any', () => {
    expect(lines(billSum(bill({ ...WITH_ADVANCE }), 'PHP')).slice(3)).toEqual([
      ['less', 'VAT withheld', '-₱150,000.00'],
      ['less', 'Down payment recovered', '-₱504,000.00'],
      ['whole', 'The client pays', '₱2,310,000.00'],
    ]);
  });

  it('goes on to what is still owed once a payment is recorded', () => {
    expect(lines(billSum(issuedBill(), 'PHP')).slice(-2)).toEqual([
      ['less', 'Paid so far', '-₱100,000.00'],
      ['owed', 'Still to collect', '₱2,864,000.00'],
    ]);
    const paid = issuedBill({ paidMinor: 296_400_000, outstandingMinor: 0 });
    expect(lines(billSum(paid, 'PHP')).at(-1)).toEqual(['less', 'Paid so far', '-₱2,964,000.00']);
  });

  it('names what a down payment and a retention bill ask for', () => {
    expect(billSum(advanceBill(), 'PHP')[0]).toEqual(
      expect.objectContaining({ name: 'Down payment', note: '15% of the contract price' }),
    );
    const release = bill({ kind: 'RetentionRelease', retentionMinor: 0, withholdingMinor: 0 });
    expect(billSum(release, 'PHP')[0]!.name).toBe('Retention released');
  });
});

describe('workWords', () => {
  it('says where a progress bill’s amount comes from, and nothing for the other kinds', () => {
    expect(workWords(bill(), 'PHP')).toBe(
      '₱5,600,000.00 of work is done to date and ₱2,240,000.00 of it was billed before. This bill includes ₱360,000.00 of VAT (12%).',
    );
    expect(workWords(advanceBill(), 'PHP')).toBe('');
  });

  it('does not count what is not there: an earlier bill, or VAT', () => {
    expect(workWords(bill({ previousCumulativeWorkMinor: 0, vatMinor: 0 }), 'PHP')).toBe(
      '₱5,600,000.00 of work is done to date, all of it in this bill. This bill includes no VAT.',
    );
  });
});

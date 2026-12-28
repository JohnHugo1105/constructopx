import { stillToCome } from './receiving-presentation';
import { receivingLine } from './receiving.fixtures';

const line = (description: string, remainingQuantity: number, unit = 'bag') =>
  receivingLine({ description, unit, remainingQuantity });

describe('stillToCome', () => {
  it('names the one item that is still coming, or says how many are', () => {
    expect(stillToCome([line('Cement', 40), line('Sand', 0)])).toBe(
      '40 bag of Cement still to come',
    );
    expect(stillToCome([line('Cement', 40), line('Sand', 5)])).toBe('2 items still to come');
    expect(stillToCome([line('Cement', 0)])).toBe('Everything has arrived');
  });
});

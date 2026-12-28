import { orderContents } from './order-contents';

describe('orderContents', () => {
  it('names an order by what is on it', () => {
    expect(orderContents({ number: 'PO-1', firstLine: 'Floor tiles', lineCount: 1 })).toBe(
      'Floor tiles',
    );
    expect(orderContents({ number: 'PO-1', firstLine: 'Floor tiles', lineCount: 3 })).toBe(
      'Floor tiles and 2 more',
    );
  });

  it('falls back to the number while there is no line to name', () => {
    expect(orderContents({ number: 'PO-1' })).toBe('PO-1');
    expect(orderContents({ number: 'PO-1', firstLine: '', lineCount: 0 })).toBe('PO-1');
    expect(orderContents({ number: 'PO-1', firstLine: 'Rebar' })).toBe('Rebar');
  });
});

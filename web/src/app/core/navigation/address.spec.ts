import { bestMatch, matchLength, pathOf } from './address';

describe('addresses', () => {
  it('drops the query, the fragment and a slash at the end', () => {
    expect(pathOf('/projects/1/costs?new=1')).toBe('/projects/1/costs');
    expect(pathOf('/projects/1/costs/#list')).toBe('/projects/1/costs');
    expect(pathOf('/')).toBe('/');
  });

  it('matches an address or a folder over it, never the start of another word', () => {
    expect(matchLength('/stock', '/stock')).toBe(6);
    expect(matchLength('/stock/42/edit', '/stock')).toBe(6);
    expect(matchLength('/stockpile', '/stock')).toBe(0);
  });

  it('lets the longest match win, and says so when nothing matches', () => {
    const entries = [['/purchasing'], ['/purchasing/suppliers'], ['/tasks', '/today']];

    expect(bestMatch('/purchasing/orders/7', entries)).toBe(0);
    expect(bestMatch('/purchasing/suppliers/new', entries)).toBe(1);
    expect(bestMatch('/tasks/3', entries)).toBe(2);
    expect(bestMatch('/change-password', entries)).toBe(-1);
  });
});

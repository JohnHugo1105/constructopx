import { asSentence } from './sentence';

describe('asSentence', () => {
  it('closes what a person typed, and never twice', () => {
    expect(asSentence('Written off')).toBe('Written off.');
    expect(asSentence('Issued with the wrong amount. ')).toBe('Issued with the wrong amount.');
    expect(asSentence('Really?')).toBe('Really?');
    expect(asSentence('  ')).toBe('');
  });
});

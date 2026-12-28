import { initialsOf } from './initials';

describe('initialsOf', () => {
  it.each([
    ['Juan Dela Cruz', 'JD'],
    ['ana bautista', 'AB'],
    ['  Ñino   Reyes ', 'ÑR'],
    ['Madonna', 'M'],
    ['', ''],
  ])('takes "%s" as "%s"', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

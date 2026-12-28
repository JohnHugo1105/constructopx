import { Permission } from '../../core/session/permissions';
import { RECORD_CHOICES, projectAt } from './record-choices';

const choice = (key: string) => RECORD_CHOICES.find((item) => item.key === key)!;

describe('the things a person can record', () => {
  it('sends a delivery to the page that shows no price, for anyone who may use it', () => {
    const { target } = choice('delivery');
    if (!('page' in target))
      throw new Error('A delivery belongs to an order, not to the open project');

    expect(target.page((permission) => permission === Permission.receivingRecord)).toEqual({
      link: ['/receiving'],
    });
    // Someone who works from purchase orders picks an approved one there.
    expect(target.page((permission) => permission === Permission.purchasingReceive)).toEqual({
      link: ['/purchasing'],
      queryParams: { status: 'Approved' },
    });
  });

  it('opens the form straight away where the page has one', () => {
    for (const key of ['report', 'cost']) {
      const { target } = choice(key);
      expect('inProject' in target && target.inProject('p1').queryParams).toEqual({ new: 1 });
    }
    for (const key of ['shop', 'task']) {
      const { target } = choice(key);
      expect('page' in target && target.page(() => true).queryParams).toEqual({ new: 1 });
    }
  });

  it('gives every choice its own key, words and permission', () => {
    expect(new Set(RECORD_CHOICES.map((item) => item.key)).size).toBe(RECORD_CHOICES.length);
    for (const item of RECORD_CHOICES) {
      expect(item.title).not.toBe('');
      expect(item.sub).not.toBe('');
      expect(item.permissions.length).toBeGreaterThan(0);
    }
  });
});

describe('projectAt', () => {
  it.each([
    ['/projects/p1/costs', 'p1'],
    ['/projects/p1', 'p1'],
    ['/projects', null],
    ['/projects/new', null],
    ['/stock/projects/p1', null],
  ])('reads the project of %s as %s', (path, id) => {
    expect(projectAt(path)).toBe(id);
  });
});

import { TestBed } from '@angular/core/testing';
import { settle, text, texts } from '../../../testing/dom';
import { Ruler, RulerGap, RulerMark, RulerPart } from './ruler';
import { nameColumns, shareOf, tickPath } from './ruler-scale';

const parts: readonly RulerPart[] = [
  { fill: 'solid', length: 50, name: 'Spent', text: '₱50', note: 'What was paid so far.' },
  {
    fill: 'soft',
    length: 0,
    name: 'Ordered, not billed',
    short: 'Ordered',
    text: '₱0',
    note: 'Nothing yet.',
  },
  { fill: 'hatched', length: 25, name: 'Likely over budget', text: '₱25' },
];
const marks: readonly RulerMark[] = [
  { at: 100, name: 'Contract price', text: '₱100' },
  { at: 50, name: 'Budget', text: '₱50' },
  { at: 75, name: 'Likely finish', text: '₱75', over: true },
];

async function open(
  inputs: {
    size?: 'lead' | 'plain' | 'mini';
    marks?: readonly RulerMark[];
    distance?: RulerGap;
    max?: number;
  } = {},
) {
  const fixture = TestBed.createComponent(Ruler);
  fixture.componentRef.setInput('label', 'Spent ₱50 of ₱100.');
  fixture.componentRef.setInput('parts', parts);
  fixture.componentRef.setInput('max', inputs.max ?? 100);
  fixture.componentRef.setInput('marks', inputs.marks ?? marks);
  if (inputs.size) fixture.componentRef.setInput('size', inputs.size);
  if (inputs.distance) fixture.componentRef.setInput('distance', inputs.distance);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('Ruler', () => {
  it('is one picture with one sentence for people who cannot see it', async () => {
    const { root } = await open();

    const picture = root.querySelector('[role="img"]')!;
    expect(picture.getAttribute('aria-label')).toBe('Spent ₱50 of ₱100.');
  });

  it('draws each length to scale and leaves out the empty ones, which the key still names', async () => {
    const { root } = await open();

    const drawn = Array.from(root.querySelectorAll<HTMLElement>('.part'));
    expect(drawn.map((part) => part.style.width)).toEqual(['50%', '25%']);
    expect(root.querySelectorAll('.key li')).toHaveLength(3);
  });

  it('tells a length that should not be there apart without its colour', async () => {
    const { root } = await open();

    expect(root.querySelectorAll('.part--hatched pattern')).toHaveLength(1);
    // Each hatch has an id of its own, or a second ruler on the page would borrow the first one's.
    const id = root.querySelector('pattern')!.getAttribute('id');
    const second = await open();
    expect(second.root.querySelector('pattern')!.getAttribute('id')).not.toBe(id);
  });

  it('names the marks from left to right with their figures', async () => {
    const { root } = await open();

    expect(texts(root, '.name')).toEqual(['Budget₱50', 'Likely finish₱75', 'Contract price₱100']);
    // The mark at the very end is the end of the bar itself, so it needs no pin.
    expect(root.querySelectorAll('.pin')).toHaveLength(2);
    expect(root.querySelectorAll('.pin--over')).toHaveLength(1);
  });

  it('draws the distance that matters above the bar, in the colour of what it leads to', async () => {
    const { root } = await open({ distance: { from: 50, to: 75, text: '₱25 over' } });

    const gap = root.querySelector<HTMLElement>('.gap')!;
    expect(text(root, '.gap__text')).toBe('₱25 over');
    expect([gap.style.left, gap.style.width]).toEqual(['50%', '25%']);
    expect(root.querySelector('.top--over')).not.toBeNull();
  });

  it('explains one length at a time when asked, and closes it again', async () => {
    const { fixture, root } = await open();
    const [spent, ordered] = Array.from(root.querySelectorAll<HTMLButtonElement>('.key button'));
    expect(root.querySelector('.note')).toBeNull();

    spent!.click();
    await settle(fixture);
    expect(text(root, '.note')).toBe('What was paid so far.');
    expect(spent!.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelectorAll('.part--dim')).toHaveLength(1);

    ordered!.click();
    await settle(fixture);
    expect(text(root, '.note')).toBe('Nothing yet.');
    expect(spent!.getAttribute('aria-expanded')).toBe('false');

    ordered!.click();
    await settle(fixture);
    expect(root.querySelector('.note')).toBeNull();
  });

  it('is only the bar in a list, where the row says the figures', async () => {
    const { root } = await open({ size: 'mini' });

    expect(root.querySelector('.key')).toBeNull();
    expect(root.querySelector('.names')).toBeNull();
    expect(root.querySelectorAll('.part')).toHaveLength(2);
  });

  it('draws nothing rather than a broken bar when there is no scale', async () => {
    const { root } = await open({ max: 0 });

    const drawn = Array.from(root.querySelectorAll<HTMLElement>('.part'));
    expect(drawn.map((part) => part.style.width)).toEqual(['0%', '0%']);
  });
});

describe('the scale of a ruler', () => {
  it('keeps every share inside the bar', () => {
    expect(shareOf(25, 100)).toBe(25);
    expect(shareOf(150, 100)).toBe(100);
    expect(shareOf(-5, 100)).toBe(0);
    expect(shareOf(5, 0)).toBe(0);
    expect(shareOf(1, 3)).toBe(33.333);
  });

  it('puts 25 to 60 marks on any length, with taller ones at every fifth and tenth', () => {
    for (const max of [1, 7, 24, 999, 48_850_000, 4_885_000_000]) {
      const ticks = tickPath(max).split('M').filter(Boolean);
      expect(ticks.length).toBeGreaterThanOrEqual(25);
      expect(ticks.length).toBeLessThanOrEqual(61);
    }
    const heights = tickPath(100)
      .split('V')
      .slice(1, 12)
      .map((part) => Number(part.split('M')[0]));
    expect(heights).toEqual([11, 5, 5, 5, 5, 8, 5, 5, 5, 5, 11]);
    expect(tickPath(0)).toBe('');
  });

  it('gives every name a column that grows with it, so two names never overlap', () => {
    // One name in the middle, two names, three with the last at the end, and a single one at the end.
    expect(nameColumns([40])).toBe('minmax(0, 40%) minmax(max-content, 1fr)');
    expect(nameColumns([40, 60])).toBe(
      'minmax(max-content, 40%) minmax(0, 20%) minmax(max-content, 1fr)',
    );
    expect(nameColumns([38, 60, 100])).toBe(
      'minmax(max-content, 38%) minmax(0, 22%) minmax(max-content, 1fr) max-content',
    );
    expect(nameColumns([40, 100])).toBe('minmax(max-content, 40%) minmax(0, 1fr) max-content');
    expect(nameColumns([100])).toBe('minmax(0, 1fr) max-content');
  });
});

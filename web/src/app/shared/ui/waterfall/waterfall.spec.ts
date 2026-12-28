import { TestBed } from '@angular/core/testing';
import { settle, texts } from '../../../testing/dom';
import { SumStep, Waterfall } from './waterfall';

async function open(steps: readonly SumStep[]) {
  const fixture = TestBed.createComponent(Waterfall);
  fixture.componentRef.setInput('steps', steps);
  await settle(fixture);
  return fixture.nativeElement as HTMLElement;
}
const bars = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('.bar')).map((bar) => [
    bar.style.left,
    bar.style.width,
  ]);

describe('Waterfall', () => {
  it('takes each deduction off the end of what is above it', async () => {
    const root = await open([
      { kind: 'whole', name: 'Work done', text: '₱100', size: 100 },
      {
        kind: 'less',
        name: 'Retention',
        text: '-₱10',
        size: 10,
        note: 'Kept until the work is accepted.',
      },
      { kind: 'less', name: 'Tax', text: '-₱20', size: 20 },
      { kind: 'whole', name: 'To pay', text: '₱70', size: 70, strong: true },
      { kind: 'owed', name: 'Still owed', text: '₱30', size: 30 },
    ]);

    expect(bars(root)).toEqual([
      ['0%', '100%'],
      ['90%', '10%'],
      ['70%', '20%'],
      ['0%', '70%'],
      ['0%', '30%'],
    ]);
    expect(texts(root, '.amount')).toEqual(['₱100', '-₱10', '-₱20', '₱70', '₱30']);
    expect(texts(root, '.step--strong dt')).toEqual(['To pay']);
  });

  it('says the names and figures, and keeps the bars from screen readers', async () => {
    const root = await open([{ kind: 'whole', name: 'Work done', text: '₱100', size: 100 }]);

    expect(root.querySelector('.track')!.getAttribute('aria-hidden')).toBe('true');
    expect(texts(root, 'dt')).toEqual(['Work done']);
  });

  it('never draws a bar to the left of zero, nor divides by it', async () => {
    const more = await open([
      { kind: 'whole', name: 'Work', text: '₱10', size: 10 },
      { kind: 'less', name: 'Tax', text: '-₱20', size: 20 },
    ]);
    expect(bars(more)).toEqual([
      ['0%', '50%'],
      ['0%', '50%'],
    ]);

    const nothing = await open([{ kind: 'whole', name: 'Work', text: '₱0', size: 0 }]);
    expect(bars(nothing)).toEqual([['0%', '0%']]);
  });
});

import { TestBed } from '@angular/core/testing';
import { settle, texts } from '../../testing/dom';
import { dayChart } from './day-scale';
import { DayTrack } from './day-track';
import { exceptionWords } from './timeclock-presentation';
import { dayRow } from './timeclock.fixtures';

const open = dayRow({ lastOut: null, lastOutLocal: null, exceptions: ['MissingTimeOut'] });

async function track(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(DayTrack);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await settle(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('DayTrack', () => {
  it('draws the hours worked, and hatches a day that was never closed so it is told apart without colour', async () => {
    const chart = dayChart([dayRow(), open]);
    const closed = await track({ bar: chart.bars[0]!.bar });
    expect(closed.querySelector<HTMLElement>('.track > i')!.style.width).not.toBe('');
    expect(closed.querySelector('pattern')).toBeNull();

    const unclosed = await track({ bar: chart.bars[1]!.bar });
    const other = await track({ bar: chart.bars[1]!.bar });
    expect(unclosed.querySelector('.track > .open pattern')).not.toBeNull();
    // Each hatch keeps an id of its own, so two on one page do not share one.
    expect(unclosed.querySelector('pattern')!.id).not.toBe(other.querySelector('pattern')!.id);
  });

  it('draws the hours of the scale once, under the bars, and nothing for a day without scans', async () => {
    const chart = dayChart([dayRow()]);
    const scale = await track({ labels: chart.labels });
    expect(texts(scale, '.scale span')).toEqual(chart.labels.map((label) => label.text));
    expect(scale.querySelector('.track')).toBeNull();

    expect((await track({ bar: null })).querySelector('.track > i')).toBeNull();
  });

  it('is for the eye only: the page says the same times in words', async () => {
    expect((await track({ bar: null })).getAttribute('aria-hidden')).toBe('true');
  });
});

describe('exceptionWords', () => {
  it('says what happened, that the hours wait for it, and what settles it', () => {
    expect(exceptionWords(open, 'MissingTimeOut')).toBe(
      "Clocked in at 7:02 am and never clocked out, so these hours can't be confirmed yet. Add the missing time out, or remove an extra time in.",
    );
    const noIn = dayRow({ firstIn: null, firstInLocal: null, exceptions: ['MissingTimeIn'] });
    expect(exceptionWords(noIn, 'MissingTimeIn')).toContain(
      'Clocked out at 5:03 pm without clocking in',
    );
  });
});

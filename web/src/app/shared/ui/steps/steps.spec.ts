import { TestBed } from '@angular/core/testing';
import { settle, text, texts } from '../../../testing/dom';
import { Step, Steps } from './steps';

async function open(steps: readonly Step[]) {
  const fixture = TestBed.createComponent(Steps);
  fixture.componentRef.setInput('label', 'Where this change stands');
  fixture.componentRef.setInput('steps', steps);
  await settle(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('Steps', () => {
  it('says what is done, marks the step it waits at, and counts it for a small screen', async () => {
    const root = await open([
      { name: 'Drafted', state: 'done' },
      { name: 'Waiting for approval', state: 'now' },
      { name: 'Approved', state: 'later' },
    ]);

    expect(root.querySelector('ol')!.getAttribute('aria-label')).toBe('Where this change stands');
    expect(texts(root, 'li')).toEqual(['Drafted, done', 'Waiting for approval', 'Approved']);
    expect(text(root, '[aria-current="step"]')).toBe('Waiting for approval');
    expect(root.querySelectorAll('.step--done app-icon')).toHaveLength(1);
    // The same in words for the eye; the list above already tells a screen reader.
    expect(texts(root, '.current > *')).toEqual(['Step 2 of 3', 'Waiting for approval']);
    expect(root.querySelector('.current')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('counts no step once every one is behind it', async () => {
    const root = await open([
      { name: 'Drafted', state: 'done' },
      { name: 'Approved', state: 'done' },
    ]);

    expect(root.querySelector('.current')).toBeNull();
    expect(root.querySelector('[aria-current]')).toBeNull();
  });
});

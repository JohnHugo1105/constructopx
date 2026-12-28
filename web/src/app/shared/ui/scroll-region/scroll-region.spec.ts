import { TestBed } from '@angular/core/testing';
import { ScrollRegion } from './scroll-region';

/** jsdom lays nothing out, so the test says how wide the contents and the box are. */
async function open(contents: number, box: number) {
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(contents);
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(box);
  const fixture = TestBed.createComponent(ScrollRegion);
  fixture.componentRef.setInput('label', 'Budget lines');
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ScrollRegion', () => {
  afterEach(() => vi.restoreAllMocks());

  it('says how to see the rest of a table that is wider than its box, and lets the keyboard scroll it', async () => {
    const root = await open(1010, 978);
    const wrap = root.querySelector('.table-wrap')!;

    expect(wrap.getAttribute('role')).toBe('region');
    expect(wrap.getAttribute('aria-label')).toBe('Budget lines');
    expect(wrap.getAttribute('tabindex')).toBe('0');
    expect(root.textContent).toContain('Scroll sideways to see more columns.');
  });

  it('adds no words and no Tab stop to a table that fits', async () => {
    const root = await open(978, 978);

    expect(root.querySelector('[tabindex], [role]')).toBeNull();
    expect(root.textContent!.trim()).toBe('');
  });
});

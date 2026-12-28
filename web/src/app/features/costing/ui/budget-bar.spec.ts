import { TestBed } from '@angular/core/testing';
import { settle } from '../../../testing/dom';
import { BudgetBar } from './budget-bar';

async function widths(budget: number, spent: number, ordered = 0) {
  const fixture = TestBed.createComponent(BudgetBar);
  fixture.componentRef.setInput('budget', budget);
  fixture.componentRef.setInput('spent', spent);
  fixture.componentRef.setInput('ordered', ordered);
  await settle(fixture);
  const root = fixture.nativeElement as HTMLElement;
  const width = (part: string) =>
    Number.parseFloat(root.querySelector<HTMLElement>(part)!.style.width);
  return { root, spent: width('.spent'), ordered: width('.ordered'), over: width('.over') };
}

describe('BudgetBar', () => {
  it('draws what is spent and what is ordered as parts of the budget', async () => {
    expect(await widths(1000, 400, 250)).toMatchObject({ spent: 40, ordered: 25, over: 0 });
  });

  it('shows only the part past the budget as over, whether it was spent or ordered', async () => {
    // 800 of 1,000 spent and 700 ordered: 1,500 in all, 500 of it past the budget.
    const ordered = await widths(1000, 800, 700);
    expect(ordered.spent).toBeCloseTo(53.3, 1);
    expect(ordered.ordered).toBeCloseTo(13.3, 1);
    expect(ordered.over).toBeCloseTo(33.3, 1);

    expect(await widths(1000, 2000)).toMatchObject({ spent: 50, ordered: 0, over: 50 });
  });

  it('is all over where there is no budget, and empty where there is nothing', async () => {
    expect(await widths(0, 500)).toMatchObject({ spent: 0, over: 100 });
    expect(await widths(0, 0)).toMatchObject({ spent: 0, ordered: 0, over: 0 });
  });

  it('is left to the eye: the amounts beside it say the same', async () => {
    expect((await widths(1000, 400)).root.getAttribute('aria-hidden')).toBe('true');
  });
});

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * How much of one budget is spent and ordered: the whole bar is the budget, or everything spent and ordered when that is more, and
 * the part past the budget is red. It only repeats the amounts beside it, so it is hidden from screen readers.
 */
@Component({
  selector: 'app-budget-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <i class="spent" [style.width.%]="parts().spent"></i>
    <i class="ordered" [style.width.%]="parts().ordered"></i>
    <i class="over" [style.width.%]="parts().over"></i>
  `,
  styles: `
    :host {
      display: flex;
      gap: 2px;
      height: 10px;
      border-radius: 3px;
      background: var(--ruler-faint);
      overflow: clip;
    }
    i {
      flex: none;
    }
    .spent {
      background: var(--ruler-solid);
    }
    .ordered {
      background: var(--ruler-soft);
    }
    .over {
      background: var(--ruler-over);
    }
  `,
})
export class BudgetBar {
  readonly budget = input.required<number>();
  readonly spent = input.required<number>();
  readonly ordered = input(0);

  protected readonly parts = computed(() => {
    const budget = Math.max(0, this.budget());
    const spent = Math.max(0, this.spent());
    const used = spent + Math.max(0, this.ordered());
    const whole = Math.max(budget, used, 1);
    const spentInside = Math.min(spent, budget);
    const usedInside = Math.min(used, budget);
    return {
      spent: (spentInside / whole) * 100,
      ordered: ((usedInside - spentInside) / whole) * 100,
      over: ((used - usedInside) / whole) * 100,
    };
  });
}

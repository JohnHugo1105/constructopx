import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

/**
 * A short row of exclusive choices that switch what a panel shows ("Division | Sub-project | Type"). Each one is a real button that says
 * whether it is the one showing (`aria-pressed`), and at least 44px tall.
 */
@Component({
  selector: 'app-segmented-control',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="switch" role="group" [attr.aria-label]="label()">
      @for (option of options(); track option.value) {
        <button
          type="button"
          class="switch__item"
          [attr.aria-pressed]="option.value === value()"
          (click)="selected.emit(option.value)"
        >
          {{ option.label }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
  `,
})
export class SegmentedControl<T extends string> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly SegmentOption<T>[]>();
  readonly value = input.required<T>();

  readonly selected = output<T>();
}

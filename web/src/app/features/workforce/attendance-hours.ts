import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Icon } from '../../shared/ui/icon/icon';
import { RowProblems } from './attendance-sheet';
import { HoursField } from './hours-field';

/** The hours and the remark of one worker's day, as typed. A blank box is null. */
export interface TypedHours {
  readonly regular: number | null;
  readonly overtime: number | null;
  readonly night: number | null;
  readonly remarks: string;
}

/**
 * The boxes of one worker's day: regular and overtime hours, and night hours with a remark once they are asked for. It holds nothing
 * itself; the page keeps what was typed and says what is wrong.
 */
@Component({
  selector: 'app-attendance-hours',
  imports: [HoursField, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (box of boxes(); track box.key) {
      <div class="field">
        <span class="field__label">{{ box.title }}</span>
        <app-hours-field
          [value]="box.value"
          [label]="box.title + ' for ' + name()"
          [stepBy]="box.stepBy"
          [max]="box.max"
          [invalid]="!!box.problem"
          [disabled]="disabled()"
          (valueChange)="set(box.key, $event)"
        />
        @if (box.problem) {
          <p class="field__error" role="alert">
            <app-icon name="error" [size]="16" /><span>{{ box.problem }}</span>
          </p>
        }
      </div>
    }
    @if (details()) {
      <div class="field remark">
        <span class="field__label">Remark (optional)</span>
        <input
          class="input"
          type="text"
          maxlength="300"
          autocomplete="off"
          placeholder="For example: left early"
          [attr.aria-label]="'Remark for ' + name()"
          [value]="hours().remarks"
          (input)="changed.emit({ remarks: textOf($event) })"
        />
        @if (problems()?.remarks; as message) {
          <p class="field__error" role="alert">
            <app-icon name="error" [size]="16" /><span>{{ message }}</span>
          </p>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
      max-width: 44rem;
    }
    .field {
      align-content: start;
      min-width: 0;
    }
    .remark {
      grid-column: 1 / -1;
    }
    @media (min-width: 48rem) {
      :host {
        grid-template-columns: repeat(3, minmax(0, 11rem));
      }
    }
  `,
})
export class AttendanceHours {
  readonly name = input.required<string>();
  readonly hours = input.required<TypedHours>();
  readonly problems = input<RowProblems>();
  /** The company's paid hours in a day: the most regular hours there can be. */
  readonly hoursPerDay = input.required<number>();
  /** Shows the night hours and the remark. */
  readonly details = input(false);
  readonly disabled = input(false);

  readonly changed = output<Partial<TypedHours>>();

  protected readonly boxes = computed(() => {
    const hours = this.hours();
    const problems = this.problems();
    const boxes = [
      {
        key: 'regular' as const,
        title: 'Regular hours',
        value: hours.regular,
        stepBy: 1,
        max: this.hoursPerDay(),
        problem: problems?.regular,
      },
      {
        key: 'overtime' as const,
        title: 'Overtime hours',
        value: hours.overtime,
        stepBy: 0.5,
        max: 24,
        problem: problems?.overtime,
      },
    ];
    if (!this.details()) return boxes;
    return [
      ...boxes,
      {
        key: 'night' as const,
        title: 'Night hours',
        value: hours.night,
        stepBy: 1,
        max: (hours.regular ?? 0) + (hours.overtime ?? 0),
        problem: problems?.night,
      },
    ];
  });

  protected set(key: 'regular' | 'overtime' | 'night', value: number | null): void {
    this.changed.emit({ [key]: value });
  }

  protected textOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}

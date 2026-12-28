import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Icon } from '../icon/icon';

export interface Step {
  readonly name: string;
  readonly state: 'done' | 'now' | 'later';
}

/**
 * Where a piece of work is on its way through a few hands: what is done, who it waits for now, and what comes after. On a phone the names
 * give way to five short bars and the step it is at, in words.
 */
@Component({
  selector: 'app-steps',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="steps" [attr.aria-label]="label()" [style.--steps]="steps().length">
      @for (step of steps(); track step.name) {
        <li
          [class]="'step step--' + step.state"
          [attr.aria-current]="step.state === 'now' ? 'step' : null"
        >
          @if (step.state === 'done') {
            <span class="tick"><app-icon name="check" [size]="18" /></span>
          }
          <span class="name">{{ step.name }}</span>
          @if (step.state === 'done') {
            <span class="visually-hidden">, done</span>
          }
        </li>
      }
    </ol>
    @if (now(); as current) {
      <p class="current" aria-hidden="true">
        <span>Step {{ current.number }} of {{ steps().length }}</span> <b>{{ current.name }}</b>
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .steps {
      display: grid;
      grid-template-columns: repeat(var(--steps), minmax(0, 1fr));
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .step {
      height: 8px;
      border-radius: 3px;
      background: var(--color-border-strong);
    }

    .tick {
      display: none;
    }

    .step--done {
      background: var(--color-success);
    }

    .step--now {
      background: var(--color-brand);
    }

    .name {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .current {
      margin-top: var(--space-2);

      span {
        margin-right: 6px;
        color: var(--color-text-muted);
      }

      b {
        font-weight: 600;
      }
    }

    @media (min-width: 56.25rem) {
      .steps {
        gap: var(--space-2);
      }

      .step {
        display: flex;
        gap: var(--space-2);
        align-items: center;
        height: auto;
        min-height: 48px;
        padding: 8px 12px;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        background: var(--color-surface-2);
        color: var(--color-text-muted);
        font-size: var(--text-sm);
        line-height: 1.3;
      }

      .tick {
        display: flex;
        flex: none;
      }

      .step--done {
        border-color: var(--color-success-border);
        background: var(--color-success-soft);
        color: var(--color-success);
      }

      .step--now {
        border-color: var(--color-brand);
        background: var(--color-surface);
        color: var(--color-text);
        font-weight: 600;
        box-shadow: inset 0 0 0 1px var(--color-brand);
      }

      .name {
        position: static;
        width: auto;
        height: auto;
        clip-path: none;
        white-space: normal;
      }

      .current {
        display: none;
      }
    }
  `,
})
export class Steps {
  readonly label = input.required<string>();
  readonly steps = input.required<readonly Step[]>();

  protected readonly now = computed(() => {
    const index = this.steps().findIndex((step) => step.state === 'now');
    return index < 0 ? null : { number: index + 1, name: this.steps()[index]!.name };
  });
}

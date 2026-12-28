import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { SessionState } from '../../../core/session/session-state';
import { formatDate } from '../../../shared/presentation/business-time';
import { formatMoney } from '../../../shared/presentation/money';
import { formatBps } from '../../../shared/presentation/percent';
import { Control } from '../../../shared/ui/form-field/control';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { currentBps, fieldText, isChanged, isLowering } from '../progress-draft';
import { ProgressState } from '../progress-state';
import { ProgressLine } from '../progress.models';

let rows = 0;

/**
 * How much of one budget line is built: a slider for a quick answer beside the exact percent. A change stays on the line, marked as not
 * saved, until the whole update is saved; a lower figure asks why. People who only read see the percent and a bar.
 */
@Component({
  selector: 'app-progress-line-row',
  imports: [Control, FormField, Icon, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <p class="name">{{ line().description }}</p>
      <p class="about">
        {{ about() }}
        @if (line().lastUpdatedOn; as day) {
          <button
            type="button"
            class="history"
            [attr.aria-label]="'History of ' + line().description + ', updated ' + date(day)"
            (click)="history.emit()"
          >
            Updated {{ date(day) }}
          </button>
        } @else {
          <b class="never">Never updated</b>
        }
      </p>
    </div>
    @if (canWrite()) {
      <input
        class="range"
        type="range"
        min="0"
        max="100"
        step="1"
        [value]="percent()"
        [attr.aria-label]="'How much of ' + line().description + ' is built'"
        [attr.aria-valuetext]="percent() + '%'"
        (input)="state.setPercentText(line(), valueOf($event))"
      />
      <div class="exact">
        <input
          class="input"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          [attr.aria-label]="'Percent built, ' + line().description"
          [attr.aria-invalid]="problem() ? 'true' : null"
          [attr.aria-describedby]="problem() ? id + '-problem' : null"
          [value]="text()"
          (input)="state.setPercentText(line(), valueOf($event))"
        />
        <span aria-hidden="true">%</span>
      </div>
      @if (problem()) {
        <p class="field__error wide" role="alert" [id]="id + '-problem'">
          <app-icon name="error" [size]="16" /><span>{{ problem() }}</span>
        </p>
      } @else if (changed()) {
        <div class="wide">
          <app-status-chip
            [label]="'Changed from ' + saved() + ', not saved'"
            tone="info"
            icon="pencil"
          />
        </div>
      }
      @if (asksWhy()) {
        <app-form-field
          class="wide"
          label="Why did it go down?"
          hint="For example, rework after an inspection."
          [error]="noteProblem()"
        >
          <textarea
            appControl
            rows="2"
            maxlength="300"
            [value]="draft()?.note ?? ''"
            (input)="state.setNote(line(), valueOf($event))"
          ></textarea>
        </app-form-field>
      }
    } @else {
      <span class="bar" aria-hidden="true"><i [style.width.%]="percent()"></i></span>
      <b class="read">{{ saved() }}</b>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 6rem;
      gap: 10px 16px;
      align-items: center;
      padding: 12px 14px;
    }
    .name {
      font-size: var(--text-md);
      font-weight: 600;
      line-height: 1.35;
      overflow-wrap: anywhere;
    }
    .about {
      color: var(--color-text-muted);
      font-size: var(--text-sm);
    }
    .never {
      color: var(--color-warning);
      font-weight: 600;
    }
    /* A full finger-sized target without a taller row, and none of it over the slider below. */
    .history {
      margin: -15px 0 -10px;
      padding: 15px 0 10px;
      border: 0;
      background: none;
      color: var(--color-brand-text);
      font-size: inherit;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    .range,
    .bar {
      grid-row: 2;
      grid-column: 1 / -1;
      width: 100%;
    }
    .range {
      height: var(--touch-target);
      margin: 0;
      accent-color: var(--color-brand);
      cursor: pointer;
    }
    .bar {
      height: 8px;
      border-radius: 4px;
      background: var(--ruler-faint);
      overflow: hidden;
    }
    .bar i {
      display: block;
      height: 100%;
      background: var(--ruler-solid);
    }
    .exact {
      position: relative;
    }
    .exact .input {
      padding-right: 30px;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .exact > span {
      position: absolute;
      top: 0;
      right: 12px;
      line-height: var(--field-height);
      color: var(--color-text-muted);
      pointer-events: none;
    }
    .read {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .wide {
      grid-column: 1 / -1;
    }
    @media (min-width: 48rem) {
      :host {
        grid-template-columns: minmax(0, 1fr) minmax(130px, 180px) 100px;
        gap: 6px 18px;
        padding: 12px 20px;
      }
      .range,
      .bar {
        grid-row: auto;
        grid-column: auto;
      }
    }
  `,
})
export class ProgressLineRow {
  protected readonly state = inject(ProgressState);
  private readonly session = inject(SessionState);

  readonly line = input.required<ProgressLine>();
  readonly canWrite = input.required<boolean>();
  /** The division, for a line that stands on its own in the list. */
  readonly place = input('');

  readonly history = output<void>();

  protected readonly id = `progress-line-${++rows}`;

  protected readonly about = computed(() => {
    const line = this.line();
    return `${[
      this.place(),
      line.wbsCode,
      `${formatMoney(line.budgetMinor, this.session.currencyCode())} budget`,
    ]
      .filter(Boolean)
      .join(', ')}. `;
  });
  protected readonly draft = computed(() => this.state.draftOf(this.line().budgetLineId));
  protected readonly text = computed(() => fieldText(this.line(), this.draft()));
  /** The slider's place, in whole percent. */
  protected readonly percent = computed(() =>
    Math.round(currentBps(this.line(), this.draft()) / 100),
  );
  protected readonly saved = computed(() => formatBps(this.line().percentBps));
  protected readonly changed = computed(() => isChanged(this.line(), this.draft()));

  private readonly refused = computed(() =>
    this.state.lineProblems().get(this.line().budgetLineId),
  );
  protected readonly problem = computed(
    () =>
      this.refused()?.percent ??
      this.refused()?.line ??
      this.state.localProblem(this.line().budgetLineId),
  );
  protected readonly noteProblem = computed(() => this.refused()?.note ?? null);
  protected readonly asksWhy = computed(
    () => isLowering(this.line(), this.draft()) || this.noteProblem() !== null,
  );

  protected readonly date = formatDate;

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }
}

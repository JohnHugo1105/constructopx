import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { SessionState } from '../../../core/session/session-state';
import { formatDate } from '../../../shared/presentation/business-time';
import { Icon, IconName } from '../../../shared/ui/icon/icon';
import { Ruler } from '../../../shared/ui/ruler/ruler';
import { describeBasis } from '../../costing/figures';
import {
  Sentence,
  Tone,
  costIndexSentence,
  finishChange,
  scheduleSentence,
  spentForWorth,
  standingRows,
  standingRuler,
} from '../progress-presentation';
import { ProgressState } from '../progress-state';
import { Progress } from '../progress.models';

/**
 * Where the work recorded so far says the project will finish: the likely finish against the budget, the work done and the margin kept.
 * While changes wait to be saved it shows what each figure would become beside what it was. Every figure is the server's.
 */
@Component({
  selector: 'app-progress-standing',
  imports: [Icon, Ruler],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (view(); as shown) {
      @if (shown.ruler; as ruler) {
        <app-ruler
          size="mini"
          [label]="ruler.label"
          [parts]="ruler.parts"
          [marks]="ruler.marks"
          [max]="ruler.max"
        />
      }
      <dl class="sum-list" [class.waiting]="state.trying()">
        @for (row of shown.rows; track row.name) {
          <div>
            <dt>{{ row.name }}</dt>
            <dd>
              {{ row.text }}
              @if (row.was) {
                <span class="was">was {{ row.was }}</span>
              }
            </dd>
          </div>
        }
      </dl>
    } @else {
      <p>
        No progress is recorded yet. Once it is, this shows where the project will finish and what
        you keep of the contract price.
      </p>
    }
    <p class="text-muted" role="status">{{ says() }}</p>
    @if (sentences().length > 0) {
      <details class="help">
        <summary>What is behind these figures</summary>
        <ul class="facts">
          @for (sentence of sentences(); track sentence.text) {
            <li>
              <app-icon
                [class]="'facts__icon facts__icon--' + sentence.tone"
                [name]="icon(sentence.tone)"
                [size]="18"
              />
              <span>{{ sentence.text }}</span>
            </li>
          }
        </ul>
        <p class="text-small text-muted">{{ footnote() }}</p>
      </details>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-3);
    }
    .sum-list > div {
      padding: 6px 0;
      border-bottom: 0;
    }
    dd {
      font-size: var(--text-md);
      font-weight: 600;
    }
    .waiting dd {
      opacity: 0.55;
    }
    .was {
      display: block;
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 400;
    }
    .facts {
      display: grid;
      gap: var(--space-2);
      margin: 0 0 var(--space-2);
      padding: 0;
      list-style: none;
    }
    .facts li {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
    }
    .facts__icon {
      flex: none;
      margin-top: 2px;
      color: var(--color-text-muted);
    }
    .facts__icon--warning {
      color: var(--color-warning);
    }
    .facts__icon--good {
      color: var(--color-success);
    }
  `,
})
export class ProgressStanding {
  protected readonly state = inject(ProgressState);
  private readonly session = inject(SessionState);

  readonly report = input.required<Progress>();
  readonly canWrite = input.required<boolean>();

  protected readonly view = computed(() => {
    const report = this.report();
    const tried = this.state.tried();
    const saved = report.hasProgress ? report.earnedValue : null;
    const value = tried ?? saved;
    if (!value) return null;
    const currency = this.session.currencyCode();
    return {
      ruler: standingRuler(value, report.basis, currency),
      rows: standingRows(value, tried ? saved : null, currency),
    };
  });

  protected readonly says = computed(() => {
    if (this.state.tryFailed())
      return "The finish can't be worked out right now. You can still save.";
    if (this.state.trying()) return 'Working out the finish…';
    const tried = this.state.tried();
    if (tried)
      return this.report().hasProgress
        ? finishChange(tried, this.report().earnedValue, this.session.currencyCode())
        : 'This is what the first update would show.';
    return this.canWrite() ? 'Move a slider to see what it does to the finish.' : '';
  });

  protected readonly sentences = computed<readonly Sentence[]>(() => {
    const report = this.report();
    if (!report.hasProgress && !this.state.tried()) return [];
    const value = this.state.tried() ?? report.earnedValue;
    const currency = this.session.currencyCode();
    return [
      spentForWorth(value, currency),
      costIndexSentence(value.cpiBps, value.spentMinor, currency),
      scheduleSentence(value.spiBps, report.plannedFrom ?? null),
    ].filter((sentence): sentence is Sentence => sentence !== null);
  });

  protected readonly footnote = computed(() => {
    const { lastUpdatedOn, basis } = this.report();
    return [
      lastUpdatedOn ? `Last updated ${formatDate(lastUpdatedOn)}.` : '',
      `${describeBasis(basis)}.`,
    ]
      .filter(Boolean)
      .join(' ');
  });

  protected icon(tone: Tone): IconName {
    return tone === 'good' ? 'check-circle' : tone === 'warning' ? 'warning' : 'info';
  }
}

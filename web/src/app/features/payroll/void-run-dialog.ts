import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { SessionState } from '../../core/session/session-state';
import { formatMoney } from '../../shared/presentation/money';
import { ReasonDialog } from '../../shared/ui/reason-dialog/reason-dialog';
import { PayrollApi } from './payroll-api';
import { postingsOf } from './payroll-rules';
import { PayrollRun } from './payroll.models';

/**
 * Voids a payroll, with a reason. A draft only releases its attendance; an approved payroll also reverses the labor cost it
 * posted to the projects, and says which. The wording follows what will really happen, because the two are very different.
 */
@Component({
  selector: 'app-void-run-dialog',
  imports: [ReasonDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-reason-dialog
      title="Void this payroll?"
      reasonLabel="Why is it being voided?"
      requiredMessage="Say why the payroll is being voided."
      confirmLabel="Void payroll"
      keepLabel="Keep payroll"
      reloadLabel="Reload payroll"
      [perform]="perform"
      (done)="voided.emit($event)"
      (dismissed)="dismissed.emit()"
      (reloaded)="reloaded.emit()"
    >
      @if (wasApproved()) {
        <p>
          Voiding an approved payroll unlocks the attendance and reverses the labor cost posted to
          the projects:
        </p>
        <ul class="postings" aria-label="Labor cost to be reversed">
          @for (posting of postings(); track posting.key) {
            <li class="postings__row">
              <span class="postings__place">{{ posting.label }}</span>
              <span class="money">{{ posting.amount }}</span>
            </li>
          }
        </ul>
      } @else {
        <p>
          Voiding this draft releases its attendance so it can be paid in a new payroll. The draft
          stays on record.
        </p>
      }
    </app-reason-dialog>
  `,
  styles: `
    .postings {
      display: grid;
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .postings__row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-3);
      padding: var(--space-2) 0;
      border-bottom: 1px solid var(--color-border);
    }

    .postings__place {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class VoidRunDialog {
  readonly run = input.required<PayrollRun>();

  /** The run the API returned once it is voided. */
  readonly voided = output<PayrollRun>();
  readonly dismissed = output<void>();
  readonly reloaded = output<void>();

  private readonly api = inject(PayrollApi);
  private readonly session = inject(SessionState);

  protected readonly wasApproved = computed(() => this.run().status === 'Approved');
  protected readonly postings = computed(() =>
    postingsOf(this.run()).map((posting) => ({
      key: posting.key,
      label: posting.label,
      amount: formatMoney(posting.amountMinor, this.session.currencyCode()),
    })),
  );

  protected readonly perform = (reason: string) => {
    const run = this.run();
    return this.api.void(run.id, reason, run.version);
  };
}

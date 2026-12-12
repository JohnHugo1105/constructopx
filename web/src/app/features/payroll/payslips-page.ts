import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionState } from '../../core/session/session-state';
import { Alert } from '../../shared/ui/alert/alert';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { Control } from '../../shared/ui/form-field/control';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { PayrollRunState } from './payroll-run-state';
import { payslipPeriod, payslipsOf, payslipsUnavailable } from './payslip-rules';

/**
 * The payslips of an approved payroll (`/payroll/:id/payslips?worker=`): one worker at a time on screen, printed one to a page. A
 * payslip shows what the worker earned, what was taken and what they take home. It never shows what the employer adds, or the
 * worker's daily rate. A draft has no payslips yet, and a voided payroll's no longer apply. Every figure comes from the API.
 */
@Component({
  selector: 'app-payslips-page',
  imports: [RouterLink, PageHeader, Alert, ApiErrorAlert, Button, Control, Skeleton],
  providers: [PayrollRunState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <app-page-header
      title="Payslips"
      backLabel="Back to the payroll"
      [backLink]="['/payroll', id()]"
      class="payslips-controls"
    />

    @switch (state.status()) {
      @case ('loading') {
        <app-skeleton [lines]="4" label="Loading payslips" />
      }
      @case ('error') {
        <app-api-error-alert
          [error]="state.error()"
          [allowRetry]="!state.error()?.isNotFound"
          reloadLabel="Try again"
          (reload)="state.reload()"
        />
      }
      @case ('ready') {
        @if (unavailable(); as reason) {
          <div class="stack payslips-controls">
            <app-alert tone="info" title="No payslips to show">{{ reason }}</app-alert>
            <p>
              <a appButton [routerLink]="['/payroll', id()]">Back to the payroll</a>
            </p>
          </div>
        } @else {
          <div class="card stack payslips-controls">
            <p class="payslips-muted">{{ period() }}</p>
            <label class="payslips-pick">
              <span class="payslips-pick__label">Worker</span>
              <select appControl [value]="selectedId()" (change)="choose($event)">
                @for (slip of slips(); track slip.workerId) {
                  <option [value]="slip.workerId" [selected]="slip.workerId === selectedId()">
                    {{ slip.workerName }} ({{ slip.employeeNumber }})
                  </option>
                }
              </select>
            </label>
            <div class="payslips-actions">
              <button appButton variant="primary" type="button" (click)="print(false)">
                Print payslip
              </button>
              @if (slips().length > 1) {
                <button appButton type="button" (click)="print(true)">Print all payslips</button>
              }
            </div>
          </div>

          <div class="payslips-sheet">
            @for (slip of shown(); track slip.workerId) {
              <article class="card payslip" [attr.aria-label]="'Payslip of ' + slip.workerName">
                <header class="payslip__head">
                  <p class="payslip__company">{{ company() }}</p>
                  <h2 class="payslip__title">Payslip</h2>
                  <p class="payslips-muted">{{ period() }}</p>
                </header>
                <p class="payslip__worker">
                  <strong>{{ slip.workerName }}</strong>
                  <span class="payslips-muted">{{ slip.employeeNumber }} · {{ slip.designation }}</span>
                </p>

                <h3 class="payslip__section">Earnings</h3>
                <ul class="payslip__rows">
                  @for (row of slip.earnings; track row.label) {
                    <li>
                      <span>
                        {{ row.label }}
                        @if (row.note) {
                          <span class="payslips-muted payslip__note">{{ row.note }}</span>
                        }
                      </span>
                      <span class="money">{{ row.amount }}</span>
                    </li>
                  }
                </ul>
                <p class="payslip__total">
                  <span>Gross pay</span><span class="money">{{ slip.gross }}</span>
                </p>

                @if (slip.deductions.length > 0) {
                  <h3 class="payslip__section">Deductions</h3>
                  <ul class="payslip__rows">
                    @for (item of slip.deductions; track $index) {
                      <li>
                        <span>{{ item.description }}</span>
                        <span class="money">{{ item.amount }}</span>
                      </li>
                    }
                  </ul>
                  <p class="payslip__total">
                    <span>Total deductions</span><span class="money">{{ slip.totalDeductions }}</span>
                  </p>
                }

                <p class="payslip__total payslip__net">
                  <span>Net pay</span><span class="money">{{ slip.net }}</span>
                </p>
              </article>
            }
          </div>
        }
      }
    }
  `,
  styles: `
    .payslips-muted {
      color: var(--color-text-muted, #5b6470);
      font-size: 0.875rem;
    }

    .payslips-pick {
      display: grid;
      gap: 0.25rem;
    }

    .payslips-pick__label {
      font-weight: 600;
    }

    .payslips-actions {
      display: grid;
      gap: 0.5rem;
    }

    .payslips-sheet {
      display: grid;
      gap: 1rem;
      margin-top: 1rem;
    }

    .payslip__head {
      text-align: center;
    }

    .payslip__company {
      font-weight: 700;
    }

    .payslip__title {
      margin: 0;
      font-size: 1.125rem;
    }

    .payslip__worker {
      display: grid;
      gap: 0.125rem;
      margin: 1rem 0 0;
    }

    .payslip__section {
      margin: 1rem 0 0.25rem;
      font-size: 0.9375rem;
    }

    .payslip__rows {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .payslip__rows li,
    .payslip__total {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.375rem 0;
    }

    .payslip__note {
      display: block;
    }

    .payslip__total {
      margin: 0;
      font-weight: 600;
      border-top: 1px solid var(--color-border, #d5d9e0);
    }

    .payslip__net {
      font-size: 1.125rem;
    }

    @media (min-width: 640px) {
      .payslips-actions {
        grid-auto-flow: column;
        justify-content: start;
      }
    }

    @media print {
      @page {
        size: A4;
        margin: 15mm;
      }

      body * {
        visibility: hidden;
      }

      .payslips-sheet,
      .payslips-sheet * {
        visibility: visible;
      }

      .payslips-controls {
        display: none !important;
      }

      .payslips-sheet {
        position: absolute;
        inset: 0 auto auto 0;
        width: 100%;
        display: block;
        margin: 0;
      }

      .payslip {
        box-shadow: none;
        border: 0;
        break-inside: avoid;
        break-after: page;
      }

      .payslip:last-of-type {
        break-after: auto;
      }
    }
  `,
})
export class PayslipsPage {
  /** The payroll run, from the address. */
  readonly id = input.required<string>();
  /** The worker to show first, from the address; the first worker when absent or unknown. */
  readonly worker = input<string | undefined>(undefined);

  protected readonly state = inject(PayrollRunState);
  private readonly session = inject(SessionState);

  protected readonly company = this.session.organizationName;
  protected readonly unavailable = computed(() =>
    this.state.status() === 'ready' ? payslipsUnavailable(this.state.run()) : null,
  );
  protected readonly period = computed(() =>
    this.state.status() === 'ready' ? payslipPeriod(this.state.run()) : '',
  );
  protected readonly slips = computed(() =>
    this.state.status() === 'ready' && !this.unavailable()
      ? payslipsOf(this.state.run(), this.session.currencyCode())
      : [],
  );

  private readonly chosenId = signal<string | null>(null);
  protected readonly selected = computed(() => {
    const wanted = this.chosenId() ?? this.worker();
    const slips = this.slips();
    return slips.find((slip) => slip.workerId === wanted) ?? slips[0] ?? null;
  });

  protected readonly selectedId = computed(() => this.selected()?.workerId ?? '');

  /** Every slip while "Print all payslips" is printing; otherwise only the chosen worker's. */
  private readonly printingAll = signal(false);
  protected readonly shown = computed(() => {
    const selected = this.selected();
    return this.printingAll() ? this.slips() : selected ? [selected] : [];
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.state.load(id));
    });
  }

  protected choose(event: Event): void {
    this.chosenId.set((event.target as HTMLSelectElement).value);
  }

  /** Prints the chosen payslip, or all of them one to a page. The page puts every slip on screen for the moment of printing only. */
  protected async print(all: boolean): Promise<void> {
    this.printingAll.set(all);
    await new Promise<void>((resolve) => setTimeout(resolve));
    try {
      window.print();
    } finally {
      this.printingAll.set(false);
    }
  }
}

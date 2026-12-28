import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { asApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { formatMoneyShort } from '../../shared/presentation/money';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { LeadPanel } from '../../shared/ui/lead-panel/lead-panel';
import { Ruler } from '../../shared/ui/ruler/ruler';
import { BillingApi } from './billing-api';
import { Receivables } from './billing.models';
import { receivablesRuler } from './receivables-ruler';

/** What clients owe the company, how late it is, and which project to follow up first: the lead of an accountant's day. */
@Component({
  selector: 'app-receivables-lead',
  imports: [RouterLink, LeadPanel, Ruler, ApiErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error(); as problem) {
      <app-api-error-alert
        [error]="problem"
        [allowRetry]="true"
        reloadLabel="Try again"
        (reload)="resource.reload()"
      />
    } @else if (view(); as lead) {
      <app-lead-panel [title]="lead.title" [strip]="lead.strip">
        @if (lead.text) {
          <p leadText>{{ lead.text }}</p>
        }
        @if (lead.ruler.max > 0) {
          <app-ruler [label]="lead.ruler.label" [parts]="lead.ruler.parts" [max]="lead.ruler.max" />
        }
        @if (lead.first; as first) {
          <p leadWhy>
            <b>{{ first.name }}</b> {{ first.owes }}
          </p>
        }
        @if (lead.first; as first) {
          <a
            leadActions
            class="btn btn--on-panel"
            [routerLink]="['/projects', first.id, 'billing']"
          >
            Open its bills
          </a>
        }
        <a leadActions class="btn btn--panel-ghost" routerLink="/billing">All client bills</a>
      </app-lead-panel>
    } @else {
      <app-lead-panel title="What clients owe" [loading]="true" />
    }
  `,
})
export class ReceivablesLead {
  private readonly api = inject(BillingApi);
  private readonly session = inject(SessionState);

  protected readonly resource = rxResource({ stream: () => this.api.receivables(1, 1) });

  protected readonly error = computed(() => {
    const failure = this.resource.error();
    return failure ? asApiError(failure) : null;
  });
  protected readonly view = computed(() =>
    this.resource.hasValue() ? present(this.resource.value(), this.session.currencyCode()) : null,
  );
}

function present(owed: Receivables, currency: string) {
  const short = (minor: number) => formatMoneyShort(minor, currency);
  const { outstandingMinor: owing, overdueMinor: late, retentionHeldMinor: kept } = owed;
  const first = owed.rows.items[0];

  return {
    title:
      late > 0
        ? `${short(late)} is late from clients`
        : owing > 0
          ? `Clients owe you ${short(owing)}, none of it late`
          : 'No client owes you anything right now',
    strip: [
      'Client bills',
      ...(owed.rows.total > 0
        ? [
            `${owed.rows.total} ${owed.rows.total === 1 ? 'project' : 'projects'} with money to come`,
          ]
        : []),
    ],
    text: [
      late > 0 && owing > late ? `They owe ${short(owing)} in all.` : '',
      kept > 0 ? `Another ${short(kept)} is kept as retention until the work is accepted.` : '',
    ]
      .filter(Boolean)
      .join(' '),
    ruler: receivablesRuler(owed, currency),
    first:
      first && first.outstandingMinor > 0
        ? {
            id: first.projectId,
            name: first.projectName,
            owes:
              first.outstandingMinor === owing
                ? 'owes all of it.'
                : `owes the most: ${short(first.outstandingMinor)}${first.overdueMinor > 0 ? `, ${first.overdueMinor === first.outstandingMinor ? 'all' : short(first.overdueMinor)} of it late` : ''}.`,
          }
        : null,
  };
}

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionState } from '../../core/session/session-state';
import { formatMoney } from '../../shared/presentation/money';
import { formatBps } from '../../shared/presentation/percent';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { injectMinWidth } from '../../shared/ui/viewport/container-width';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { SUBCONTRACT_STATUS } from './subcontract-presentation';
import { SubcontractListItem } from './subcontracts.models';

/**
 * Subcontract rows: a table where there is room for one and cards elsewhere. Each says who does the work, its state, how much of the revised sum
 * is certified, and what is still owed (only when something is). Every figure is the API's.
 */
@Component({
  selector: 'app-subcontract-rows',
  imports: [RouterLink, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (viewport.isTablet() && roomForTable()) {
      <div class="table-wrap" role="region" aria-label="Subcontracts" tabindex="0">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Subcontract</th>
              <th scope="col">Status</th>
              <th scope="col" class="num">
                Revised sum <span class="cell-sub">{{ basisWords() }}</span>
              </th>
              <th scope="col" class="num">
                Certified <span class="cell-sub">{{ basisWords() }}</span>
              </th>
              <th scope="col" class="num">
                Owed <span class="cell-sub">after deductions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track row.id) {
              <tr>
                <th scope="row">
                  <a class="row-link" [routerLink]="['/subcontracts', row.id]">{{ row.what }}</a>
                  <span class="cell-sub">{{ row.about }}</span>
                </th>
                <td>
                  <app-status-chip [label]="row.status.label" [tone]="row.status.tone" [icon]="row.status.icon" />
                </td>
                <td class="num" [class.amount--void]="row.cancelled">
                  {{ row.revised }}
                  <span class="cell-sub">{{ row.revisedOther }}</span>
                </td>
                <td class="num">
                  {{ row.certified }}
                  @if (row.percent) {
                    <span class="cell-sub">{{ row.percent }}</span>
                  }
                </td>
                <td class="num">{{ row.owed || '-' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <ul class="card-list">
        @for (row of rows(); track row.id) {
          <li class="row-card">
            <div class="row-card__head">
              <a class="row-card__title row-link row-link--stretch" [routerLink]="['/subcontracts', row.id]">{{
                row.what
              }}</a>
              <app-status-chip [label]="row.status.label" [tone]="row.status.tone" [icon]="row.status.icon" />
            </div>
            <p class="text-small text-muted">{{ row.about }}</p>
            <p class="text-small">
              Certified <span class="money">{{ row.certified }}</span> of
              <span class="money" [class.amount--void]="row.cancelled">{{ row.revised }}</span> {{ basisWords() }}
              @if (row.percent) {
                ({{ row.percent }})
              }
            </p>
            @if (row.owed) {
              <p class="text-small">
                Owed <span class="money">{{ row.owed }}</span>
              </p>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class SubcontractRows {
  readonly items = input.required<readonly SubcontractListItem[]>();
  /** Name the project on each row (the section list); a project's own tab leaves it out. */
  readonly showProject = input(true);

  protected readonly viewport = inject(Viewport);
  protected readonly roomForTable = injectMinWidth(48);
  private readonly session = inject(SessionState);

  private readonly withVat = computed(() => (this.items()[0]?.basis ?? 'IncludingVat') === 'IncludingVat');
  protected readonly basisWords = computed(() => (this.withVat() ? 'with VAT' : 'before VAT'));
  protected readonly otherWords = computed(() => (this.withVat() ? 'before VAT' : 'with VAT'));

  private onBasis(item: SubcontractListItem, which: 'revised' | 'certified'): number {
    return this.pick(item, which, this.withVat());
  }

  private otherBasis(item: SubcontractListItem, which: 'revised' | 'certified'): number {
    return this.pick(item, which, !this.withVat());
  }

  /** The server's own net and gross figures; an older answer without them falls back to the one amount it has. */
  private pick(item: SubcontractListItem, which: 'revised' | 'certified', gross: boolean): number {
    const fallback = which === 'revised' ? item.revisedSumMinor : item.certifiedWorkMinor;
    if (which === 'revised') return (gross ? item.revisedSumGrossMinor : item.revisedSumNetMinor) ?? fallback;
    return (gross ? item.certifiedGrossMinor : item.certifiedNetMinor) ?? fallback;
  }

  protected readonly rows = computed(() => {
    const currency = this.session.currencyCode();
    return this.items().map((item) => {
      const place = item.subProjectName ? `${item.projectName}, ${item.subProjectName}` : item.projectName;
      return {
        id: item.id,
        what: item.title,
        about: [item.number, item.subcontractorName, this.showProject() ? place : ''].filter(Boolean).join(', '),
        cancelled: item.status === 'Cancelled',
        status: SUBCONTRACT_STATUS[item.status],
        // One basis on every row (the company's comparison setting), so the column can be read down and added; the other basis is a note.
        revised: formatMoney(this.onBasis(item, 'revised'), currency),
        revisedOther: `${formatMoney(this.otherBasis(item, 'revised'), currency)} ${this.otherWords()}`,
        certified: formatMoney(this.onBasis(item, 'certified'), currency),
        percent: item.certifiedWorkMinor > 0 && item.percentCertifiedBps !== null ? formatBps(item.percentCertifiedBps) : '',
        owed: item.outstandingMinor > 0 ? formatMoney(item.outstandingMinor, currency) : '',
      };
    });
  });
}

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { tap } from 'rxjs';
import { asApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { LeadPanel } from '../../shared/ui/lead-panel/lead-panel';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { ReceivablesLead } from '../billing/receivables-lead';
import { StockDigest } from '../inventory/stock-digest';
import { NeedsActionApi } from '../needs-action/needs-action-api';
import { totalOf } from '../needs-action/needs-action-presentation';
import { NeedsActionState } from '../needs-action/needs-action-state';
import { WaitingList } from '../needs-action/waiting-list';
import { OutlookApi } from '../outlook/outlook-api';
import { OutlookLead } from '../outlook/outlook-lead';
import { PayDigest } from '../payroll/pay-digest';
import { NextDeliveryLead } from '../receiving/next-delivery-lead';
import { SiteDigest } from '../site-diary/site-digest';
import { PayableDigest } from '../subcontracts/payable-digest';
import { HoursLead } from '../timeclock/hours-lead';
import { leadFor } from './today-lead';

/**
 * The page a day starts on: one answer that fits the person's role, then everything that waits on them, then a short look at what else
 * they keep an eye on. Reading the waiting list also sets the number on the menu, so the two always agree.
 */
@Component({
  selector: 'app-today-page',
  imports: [
    RouterLink,
    PageHeader,
    LeadPanel,
    EmptyState,
    ApiErrorAlert,
    OutlookLead,
    ReceivablesLead,
    HoursLead,
    NextDeliveryLead,
    WaitingList,
    SiteDigest,
    PayableDigest,
    PayDigest,
    StockDigest,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './today-page.html',
})
export class TodayPage {
  private readonly session = inject(SessionState);
  private readonly needsAction = inject(NeedsActionApi);
  private readonly badge = inject(NeedsActionState);
  private readonly outlooks = inject(OutlookApi);

  protected readonly lead = computed(() =>
    leadFor(this.session.roles(), (permission) => this.session.can(permission)),
  );
  /** Someone whose role acts on nothing would only ever see an empty list. */
  protected readonly hasWaiting = this.badge.applies;
  protected readonly canManageProjects = this.session.permit(Permission.projectsManage);
  protected readonly canReadDiary = this.session.permit(Permission.diaryRead);
  protected readonly canReadSubcontracts = this.session.permit(Permission.subcontractsRead);
  protected readonly canReadPayroll = this.session.permit(Permission.payrollRead);
  protected readonly canReadStock = this.session.permit(Permission.inventoryRead);

  private readonly waiting = rxResource({
    params: () => (this.hasWaiting() ? {} : undefined),
    stream: () =>
      this.needsAction.get().pipe(tap((result) => this.badge.setTotal(totalOf(result.groups)))),
  });
  private readonly company = rxResource({
    params: () => (this.lead() === 'cost' ? {} : undefined),
    stream: () => this.outlooks.company(),
  });

  constructor() {
    // A tab that comes back to the front reloads the page, which also sets the badge: the two never disagree.
    this.badge.reloadPageWhenVisible(() => this.reload(), inject(DestroyRef));
  }

  protected readonly groups = computed(() =>
    this.waiting.hasValue() ? this.waiting.value().groups : null,
  );
  protected readonly waitingError = computed(() => {
    const failure = this.waiting.error();
    return failure ? asApiError(failure) : null;
  });
  protected readonly outlook = computed(() =>
    this.company.hasValue() ? this.company.value() : null,
  );
  protected readonly outlookError = computed(() => {
    const failure = this.company.error();
    return failure ? asApiError(failure) : null;
  });

  /** The site the lead's project is built on, while work is going on there. */
  protected readonly siteProjectId = computed(() => {
    const project = this.outlook()?.project;
    return project?.projectStatus === 'Active' && this.canReadDiary() ? project.projectId : null;
  });

  /** "1 of 4 open projects needs a look". Nothing with a single project: the lead has said it all. */
  protected readonly projectsLine = computed(() => {
    const outlook = this.outlook();
    if (!outlook || outlook.projectCount < 2) return '';
    const { projectCount, attentionCount } = outlook;
    return attentionCount === 0
      ? `None of ${projectCount} open projects needs a look`
      : `${attentionCount} of ${projectCount} open projects ${attentionCount === 1 ? 'needs' : 'need'} a look`;
  });

  protected reload(): void {
    this.waiting.reload();
    this.company.reload();
  }
}

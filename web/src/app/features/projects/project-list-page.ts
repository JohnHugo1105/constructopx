import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDate } from '../../shared/presentation/business-time';
import { formatMoneyShort } from '../../shared/presentation/money';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { Ruler } from '../../shared/ui/ruler/ruler';
import { SearchBox } from '../../shared/ui/search-box/search-box';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { describeBasis } from '../costing/figures';
import { healthOf, presentStatus } from '../costing/health';
import { CostPosition } from '../costing/ui/cost-position';
import { presentStanding } from '../outlook/outlook-presentation';
import { ProjectListState } from './project-list-state';
import { PROJECT_FILTERS, PROJECT_STATUS, filterLabel, isFinished } from './project-status';

/** With this few projects the whole list is on screen, so search and filters would only push it down. */
const FEW_PROJECTS = 5;

/**
 * Every project. People who see costs get one sheet per project, the ones that need a look first: how far the money reaches and where the
 * project will finish. Everyone else gets the names, places and dates.
 */
@Component({
  selector: 'app-project-list-page',
  imports: [
    RouterLink,
    PageHeader,
    SearchBox,
    Button,
    Icon,
    StatusChip,
    Ruler,
    Pager,
    EmptyState,
    Skeleton,
    ApiErrorAlert,
    CostPosition,
  ],
  providers: [ProjectListState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-list-page.html',
  styleUrl: './project-list-page.scss',
})
export class ProjectListPage {
  protected readonly state = inject(ProjectListState);
  private readonly session = inject(SessionState);

  protected readonly canManage = this.session.permit(Permission.projectsManage);
  protected readonly filters = PROJECT_FILTERS;
  protected readonly filterLabel = filterLabel;

  protected readonly showTools = computed(
    () => this.state.total() > FEW_PROJECTS || this.state.query.isFiltered(),
  );

  /** The rows with their words and amounts worked out, so the template only prints them. */
  protected readonly rows = computed(() => {
    const currency = this.session.currencyCode();
    const result = this.state.result();
    const basis = result?.company?.basis ?? 'IncludingVat';
    const recordsWork = this.session.can(Permission.progressRead);
    return (result?.projects ?? []).map((project) => {
      const standing = 'health' in project ? project : null;
      const health = healthOf(standing?.healthSignal?.health ?? standing?.health);
      // A finished project is not "on track" to anywhere: only having cost more than its budget still says something.
      const saysHealth = isFinished(project.status)
        ? health === 'OverBudget' || health === 'Unbudgeted'
        : health !== 'NoActivity';
      return {
        id: project.id,
        name: project.name,
        about: [
          [project.client, project.location].filter(Boolean).join(', '),
          project.targetEndDate
            ? `${formatDate(project.startDate)} to ${formatDate(project.targetEndDate)}`
            : `From ${formatDate(project.startDate)}`,
        ]
          .filter(Boolean)
          .join('. '),
        // "Active" is what a project normally is, so only the other states are worth a chip.
        status: project.status === 'Active' ? null : PROJECT_STATUS[project.status],
        health:
          standing && saysHealth
            ? presentStatus(standing.healthSignal, standing.health, currency)
            : null,
        standing: standing && presentStanding(standing, basis, currency, recordsWork),
      };
    });
  });

  protected readonly attention = computed(() => {
    const totals = this.state.result()?.company?.totals;
    if (!totals || totals.projectCount < 2) return '';
    const { overBudget, unbudgeted, nearLimit, forecastOverBudget } = totals.healthCounts;
    const count = overBudget + unbudgeted + nearLimit + forecastOverBudget;
    if (count === 0) return '';
    return `${count} of ${totals.projectCount} ${count === 1 ? 'needs a look and is' : 'need a look and are'} listed first.`;
  });

  /** All projects added up, once there is more than one and money to add. */
  protected readonly company = computed(() => {
    const report = this.state.result()?.company;
    if (!report || report.totals.projectCount < 2 || report.totals.health === 'NoActivity')
      return null;
    const short = (minor: number) => formatMoneyShort(minor, this.session.currencyCode());
    return {
      totals: report.totals,
      title: `All ${report.totals.projectCount} projects together`,
      answer: `${short(report.totals.actualMinor)} spent of ${short(report.totals.budgetMinor)}`,
      basis: describeBasis(report.basis),
    };
  });
}

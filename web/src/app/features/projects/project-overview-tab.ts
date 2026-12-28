import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { asApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDate } from '../../shared/presentation/business-time';
import { formatMoney } from '../../shared/presentation/money';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { LeadPanel } from '../../shared/ui/lead-panel/lead-panel';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { Discussion } from '../collaboration/discussion';
import { DivisionGaps } from '../outlook/division-gaps';
import { OutlookApi } from '../outlook/outlook-api';
import { OutlookLead } from '../outlook/outlook-lead';
import { contractPriceOf } from './contract-price';
import { ProjectActions } from './project-actions';
import { ProjectContext } from './project-context';
import { isFinished } from './project-status';
import { SubProjectsPanel } from './sub-projects-panel';

/**
 * The default tab of a project. People who see costs start with where it will finish and which part of the work is out of step;
 * everyone gets its details, its sub-projects and its discussion.
 */
@Component({
  selector: 'app-project-overview-tab',
  imports: [
    RouterLink,
    ApiErrorAlert,
    LeadPanel,
    OutlookLead,
    DivisionGaps,
    ProjectActions,
    SubProjectsPanel,
    Discussion,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack stack--loose">
      @if (seesCosts()) {
        @if (error(); as problem) {
          <app-api-error-alert
            [error]="problem"
            [allowRetry]="true"
            reloadLabel="Try again"
            (reload)="resource.reload()"
          />
        } @else if (outlook(); as data) {
          <app-outlook-lead [outlook]="data" />
        } @else {
          <app-lead-panel title="Where this project will finish" [loading]="true" />
        }
      }

      <div class="split">
        @if (gaps(); as data) {
          <app-division-gaps [outlook]="data" />
        }
        <div class="side stack">
          <section class="card" aria-labelledby="details-heading">
            <div class="panel-head">
              <h2 id="details-heading" class="card__title">Project details</h2>
              @if (context.canManage()) {
                @if (viewport.isTablet() || context.project().status !== 'Active') {
                  <a class="text-link" [routerLink]="['/projects', context.project().id, 'edit']"
                    >Edit project</a
                  >
                } @else {
                  <app-project-actions [menuOnly]="true" />
                }
              }
            </div>
            <dl class="sum-list">
              @for (item of details(); track item.label) {
                <div>
                  <dt>{{ item.label }}</dt>
                  <dd [class.text-muted]="item.empty">{{ item.value }}</dd>
                </div>
              }
            </dl>
          </section>
          <app-sub-projects-panel />
        </div>
        <app-discussion class="card" kind="Project" [targetId]="context.project().id" />
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .sum-list {
      margin-block: -10px;
    }

    @media (min-width: 68.75rem) {
      /* The side column runs beside both sheets of the main one, however tall either is. */
      .split {
        grid-template-rows: auto 1fr;
      }
      .side {
        grid-row: 1 / span 2;
        grid-column: 2;
      }
    }
  `,
})
export class ProjectOverviewTab {
  protected readonly context = inject(ProjectContext);
  protected readonly viewport = inject(Viewport);
  private readonly session = inject(SessionState);
  private readonly outlooks = inject(OutlookApi);

  protected readonly seesCosts = this.session.permit(Permission.costsRead);

  // The project's version is part of the question, so finishing or reopening it asks again.
  protected readonly resource = rxResource({
    params: () => {
      const { id, version } = this.context.project();
      return this.seesCosts() ? { id, version } : undefined;
    },
    stream: ({ params }) => this.outlooks.project(params.id),
  });
  protected readonly outlook = computed(() =>
    this.resource.hasValue() ? this.resource.value() : null,
  );
  protected readonly error = computed(() => {
    const failure = this.resource.error();
    return failure ? asApiError(failure) : null;
  });

  /** Only once there is progress to hold the costs against, and while something can still be done about it. */
  protected readonly gaps = computed(() => {
    const outlook = this.outlook();
    return outlook?.forecast && !isFinished(outlook.projectStatus) ? outlook : null;
  });

  protected readonly details = computed(() => {
    const project = this.context.project();
    const price = contractPriceOf(project.contractPriceMinor);
    const row = (label: string, value: string | null) => ({
      label,
      value: value ?? 'Not set',
      empty: value === null,
    });
    return [
      row('Client', project.client),
      row('Location', project.location),
      // Only people who see costs are told the price; for everyone else the row is absent, not "Not set".
      ...(this.seesCosts()
        ? [
            row(
              'Contract price',
              price === null ? null : formatMoney(price, this.session.currencyCode()),
            ),
          ]
        : []),
      row('Start date', formatDate(project.startDate)),
      row('Target end date', project.targetEndDate ? formatDate(project.targetEndDate) : null),
    ];
  });
}

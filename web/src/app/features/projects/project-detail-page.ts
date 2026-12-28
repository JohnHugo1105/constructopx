import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { SectionState } from '../../core/layout/section-state';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { Alert } from '../../shared/ui/alert/alert';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { TabNav } from '../../shared/ui/tab-nav/tab-nav';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { ProjectActions } from './project-actions';
import { ProjectContext } from './project-context';
import { PROJECT_STATUS } from './project-status';
import { projectNavigation } from './project-views';

/**
 * A project: its name, what can be done with it as a whole, and five tabs for what belongs to it (Money and Site hold several views). The
 * page provides the ProjectContext that the tabs under it read. An archived project says so and is read-only.
 */
@Component({
  selector: 'app-project-detail-page',
  imports: [
    RouterLink,
    RouterOutlet,
    PageHeader,
    Alert,
    ApiErrorAlert,
    Button,
    Skeleton,
    StatusChip,
    TabNav,
    ProjectActions,
  ],
  providers: [ProjectContext],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-detail-page.html',
  styles: `
    :host {
      display: block;
    }
  `,
})
export class ProjectDetailPage {
  /** Bound from the route (`/projects/:id`). */
  readonly id = input.required<string>();

  protected readonly context = inject(ProjectContext);
  private readonly session = inject(SessionState);
  private readonly place = inject(SectionState);
  private readonly viewport = inject(Viewport);

  /** The five tabs, and the views inside the open one. */
  protected readonly sections = computed(() =>
    projectNavigation(this.id(), this.place.path(), (permission) => this.session.can(permission)),
  );

  /**
   * What happens to the project as a whole is offered on its Overview only; each tab keeps its own action. On a phone a running project
   * offers it beside its details instead, so the page opens straight on its tabs.
   */
  protected readonly actionsInHeader = computed(
    () =>
      this.context.status() === 'ready' &&
      this.onOverview() &&
      (this.viewport.isTablet() || this.context.project().status !== 'Active'),
  );

  /** On every other tab: the state of a project that is not simply running. An archived one says so in its banner. */
  protected readonly state = computed(() => {
    if (this.context.status() !== 'ready' || this.context.isArchived()) return null;
    const { status } = this.context.project();
    return status === 'Active' ? null : PROJECT_STATUS[status];
  });

  protected readonly canRestore = this.session.permit(Permission.projectsManage);
  protected readonly onOverview = computed(() => this.sections().openTab === 'Overview');

  protected readonly archiveNote = computed(() => {
    const project = this.context.project();
    if (project.archiveReason === 'Finished') return ' (finished project)';
    return project.archiveNote ? ` (${project.archiveNote})` : '';
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.context.load(id));
    });
  }

  protected async reload(): Promise<void> {
    this.context.actionError.set(null);
    await this.context.reload();
  }
}

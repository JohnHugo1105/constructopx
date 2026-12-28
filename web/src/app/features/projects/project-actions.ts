import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { asApiError } from '../../core/api/api-error';
import { ToastService } from '../../core/notifications/toast-service';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { Button } from '../../shared/ui/button/button';
import { ConfirmDialog } from '../../shared/ui/dialog/confirm-dialog';
import { Icon } from '../../shared/ui/icon/icon';
import { Menu } from '../../shared/ui/menu/menu';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { ArchiveProjectDialog } from './archive-project-dialog';
import { ProjectContext } from './project-context';
import {
  LIFECYCLE_DONE,
  LIFECYCLE_LABELS,
  LifecycleAction,
  PROJECT_STATUS,
  lifecyclePlan,
} from './project-status';
import { ProjectsApi } from './projects-api';
import { Project } from './projects.models';

/**
 * What can be done with a project as a whole: its next step as a button, the rest under "More", and its state when it is anything but
 * running. On a phone "More" is only its three dots, so the next step keeps the room. `menuOnly` keeps just the menu, editing included, for a phone, where a running project's page opens straight on its tabs. A
 * refusal goes to the project's context, so the page can say it at the top wherever the action was chosen.
 */
@Component({
  selector: 'app-project-actions',
  imports: [RouterLink, ArchiveProjectDialog, Button, ConfirmDialog, Icon, Menu, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!menuOnly() && context.project().status !== 'Active') {
      <app-status-chip [label]="status().label" [tone]="status().tone" [icon]="status().icon" />
    }
    @if (canManage()) {
      @if (!menuOnly() && plan().primary; as primary) {
        <button
          appButton
          type="button"
          [busy]="busyAction() === primary"
          (click)="perform(primary)"
        >
          {{ labels[primary] }}
        </button>
      }
      @if (inMenu().length > 0) {
        <app-menu ariaLabel="More project actions" align="end" [iconOnly]="!viewport.isTablet()">
          <span menuTrigger class="trigger">
            @if (viewport.isTablet()) {
              More
            } @else {
              <app-icon name="more" [size]="20" />
            }
          </span>
          @if (menuOnly() && context.canManage()) {
            <a class="menu__item" [routerLink]="['/projects', context.project().id, 'edit']"
              >Edit project</a
            >
          }
          @for (action of inMenu(); track action) {
            <button type="button" class="menu__item" (click)="perform(action)">
              {{ labels[action] }}
            </button>
          }
        </app-menu>
      }
    }

    @if (completeOpen()) {
      <app-confirm-dialog
        [title]="'Mark ' + context.name() + ' completed?'"
        message="Late costs and bills can still be recorded. Archive it once nothing more will come, and it becomes read-only."
        confirmLabel="Mark completed"
        [busy]="busyAction() === 'complete'"
        (confirmed)="confirmComplete()"
        (cancelled)="completeOpen.set(false)"
      />
    }

    @if (archiveOpen()) {
      <app-archive-project-dialog
        [project]="context.project()"
        (archived)="archived($event)"
        (dismissed)="archiveOpen.set(false)"
        (reloaded)="reload()"
      />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }

    .trigger {
      display: inline-flex;
    }
  `,
})
export class ProjectActions {
  /** Only the menu, with the next step as its first item. */
  readonly menuOnly = input(false);

  protected readonly context = inject(ProjectContext);
  protected readonly viewport = inject(Viewport);
  private readonly api = inject(ProjectsApi);
  private readonly toast = inject(ToastService);

  protected readonly canManage = inject(SessionState).permit(Permission.projectsManage);
  protected readonly labels = LIFECYCLE_LABELS;
  protected readonly archiveOpen = signal(false);
  protected readonly completeOpen = signal(false);
  protected readonly busyAction = signal<LifecycleAction | null>(null);

  protected readonly status = computed(() => PROJECT_STATUS[this.context.project().status]);
  protected readonly plan = computed(() => lifecyclePlan(this.context.project().status));
  protected readonly inMenu = computed(() => {
    const { primary, more } = this.plan();
    return this.menuOnly() && primary ? [primary, ...more] : more;
  });

  protected async perform(action: LifecycleAction): Promise<void> {
    if (this.busyAction() !== null) return;
    if (action === 'archive') this.archiveOpen.set(true);
    else if (action === 'complete') this.completeOpen.set(true);
    else await this.run(action);
  }

  /** The person confirmed "Mark completed". */
  protected async confirmComplete(): Promise<void> {
    await this.run('complete');
    this.completeOpen.set(false);
  }

  protected archived(project: Project): void {
    this.context.replace(project);
    this.archiveOpen.set(false);
    this.toast.success(LIFECYCLE_DONE.archive);
  }

  protected async reload(): Promise<void> {
    this.archiveOpen.set(false);
    await this.context.reload();
  }

  private async run(action: Exclude<LifecycleAction, 'archive'>): Promise<void> {
    if (this.busyAction() !== null) return;

    const project = this.context.project();
    this.busyAction.set(action);
    this.context.actionError.set(null);
    try {
      const updated = await firstValueFrom(
        this.api.transition(project.id, action, project.version),
      );
      this.context.replace(updated);
      this.toast.success(LIFECYCLE_DONE[action]);
    } catch (failure) {
      this.context.actionError.set(asApiError(failure));
    } finally {
      this.busyAction.set(null);
    }
  }
}

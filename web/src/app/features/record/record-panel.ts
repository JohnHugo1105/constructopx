import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { asApiError } from '../../core/api/api-error';
import { SectionState } from '../../core/layout/section-state';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ProjectsApi } from '../projects/projects-api';
import { RECORD_CHOICES, RecordChoice, RecordTarget, projectAt } from './record-choices';

/**
 * "What do you want to record?": the things a person's role records, each leading to the page that records it. Something that belongs to
 * a project goes straight to the project that is open, or to the only one there is; otherwise the panel asks which one.
 */
@Component({
  selector: 'app-record-panel',
  imports: [ApiErrorAlert, Button, Dialog, EmptyState, Icon, RouterLink, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog
      variant="panel"
      [title]="chosen() ? 'Which project?' : 'What do you want to record?'"
      [subtitle]="chosen()?.title ?? ''"
      (closed)="closed.emit()"
    >
      @if (!chosen()) {
        <ul class="pick-list">
          @for (choice of choices; track choice.key) {
            <li>
              <button type="button" class="pick" (click)="choose(choice)">
                <span class="pick__icon"><app-icon [name]="choice.icon" /></span>
                <span>
                  <span class="pick__title">{{ choice.title }}</span>
                  <span class="pick__sub">{{ choice.sub }}</span>
                </span>
                <app-icon name="chevron-right" [size]="18" />
              </button>
            </li>
          }
        </ul>
      } @else if (error(); as problem) {
        <app-api-error-alert
          [error]="problem"
          [allowRetry]="true"
          reloadLabel="Try again"
          (reload)="projects.reload()"
        />
      } @else if (!open()) {
        <app-skeleton variant="card" [lines]="3" label="Loading projects" />
      } @else if (open()!.length === 0) {
        <app-empty-state
          icon="building"
          title="No project is open"
          message="This is recorded on a project. Add one first, or reopen a completed one."
        >
          @if (canAddProject()) {
            <a appButton variant="primary" routerLink="/projects/new">New project</a>
          }
        </app-empty-state>
      } @else {
        <ul class="pick-list">
          @for (project of open(); track project.id) {
            <li>
              <button type="button" class="pick" (click)="goTo(project.id)">
                <span class="pick__icon"><app-icon name="building" /></span>
                <span class="pick__title">{{ project.name }}</span>
                <app-icon name="chevron-right" [size]="18" />
              </button>
            </li>
          }
        </ul>
      }
      @if (chosen()) {
        <div dialogActions class="dialog-actions">
          <button appButton type="button" (click)="startAgain()">Record something else</button>
        </div>
      }
    </app-dialog>
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class RecordPanel {
  readonly closed = output<void>();
  private readonly session = inject(SessionState);
  private readonly api = inject(ProjectsApi);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly here = projectAt(inject(SectionState).path());
  private readonly can = (permission: string) => this.session.can(permission);

  protected readonly choices = RECORD_CHOICES.filter((choice) => choice.permissions.some(this.can));
  protected readonly canAddProject = this.session.permit(Permission.projectsManage);
  /** The choice that still needs a project. */
  protected readonly chosen = signal<RecordChoice | null>(null);
  protected readonly projects = rxResource({
    params: () => (this.chosen() ? true : undefined),
    stream: () => this.api.lookup(),
  });
  protected readonly error = computed(() => {
    const failure = this.projects.error();
    return failure ? asApiError(failure) : null;
  });
  /** The projects where work goes on. */
  protected readonly open = computed(() =>
    this.projects.hasValue()
      ? this.projects.value().filter((project) => project.status !== 'Completed')
      : null,
  );

  constructor() {
    // With one open project there is nothing to ask.
    effect(() => {
      const projects = this.open();
      if (projects?.length === 1) untracked(() => this.goTo(projects[0]!.id));
      // The projects arrive after the question: the keyboard starts on the first of them.
      else if (projects?.length) untracked(() => this.focusFirst());
    });
  }

  protected choose(choice: RecordChoice): void {
    if ('page' in choice.target) this.go(choice.target.page(this.can));
    else if (this.here) this.go(choice.target.inProject(this.here));
    else {
      this.chosen.set(choice);
      this.focusFirst();
    }
  }

  protected goTo(projectId: string): void {
    const target = this.chosen()?.target;
    if (target && 'inProject' in target) this.go(target.inProject(projectId));
  }

  protected startAgain(): void {
    this.chosen.set(null);
    this.focusFirst();
  }

  /** The panel closes first, so that a page asked to open its form does so on a clear screen. */
  private go(target: RecordTarget): void {
    this.closed.emit();
    void this.router.navigate([...target.link], { queryParams: target.queryParams ?? {} });
  }

  private focusFirst(): void {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>('.pick, .dialog__footer button')
          ?.focus(),
      {
        injector: this.injector,
      },
    );
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { LeadPanel } from '../../shared/ui/lead-panel/lead-panel';
import { Ruler } from '../../shared/ui/ruler/ruler';
import { ProjectOutlook } from './outlook.models';
import { presentOutlook } from './outlook-presentation';

/**
 * Where a project will finish, why, and the one thing to do about it: the lead of Today and of a project's Overview, so the two never
 * tell a different story. `home` adds the way to the project, for a page that is not the project's own.
 */
@Component({
  selector: 'app-outlook-lead',
  imports: [RouterLink, LeadPanel, Ruler],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-lead-panel [title]="view().title" [strip]="view().strip">
      @if (view().detail || view().margin) {
        <p leadText>
          <span class="wide-only">{{ view().detail }} </span>{{ view().margin }}
        </p>
      }
      @if (view().ruler; as ruler) {
        <app-ruler
          [label]="ruler.label"
          [parts]="ruler.parts"
          [marks]="ruler.marks"
          [distance]="ruler.distance"
          [max]="ruler.max"
        />
      }
      @if (view().why; as why) {
        <p leadWhy>
          <b>{{ why.point }}</b> {{ why.rest }}
        </p>
      }
      <a
        leadActions
        class="btn btn--on-panel"
        [routerLink]="['/projects', outlook().projectId, view().step.page]"
        >{{ view().step.label }}</a
      >
      @if (home()) {
        <a
          leadActions
          class="btn btn--panel-ghost"
          [routerLink]="['/projects', outlook().projectId]"
        >
          Open project
        </a>
      }
    </app-lead-panel>
  `,
})
export class OutlookLead {
  readonly outlook = input.required<ProjectOutlook>();
  readonly home = input(false);

  private readonly session = inject(SessionState);

  protected readonly view = computed(() =>
    presentOutlook(this.outlook(), {
      currency: this.session.currencyCode(),
      named: this.home(),
      canWriteBudget: this.session.can(Permission.costsWrite),
      canReadProgress: this.session.can(Permission.progressRead),
      canWriteProgress: this.session.can(Permission.progressWrite),
    }),
  );
}

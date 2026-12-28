import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { defaultIfEmpty, forkJoin } from 'rxjs';
import { sectionEntry } from '../../core/layout/navigation';
import { SectionState } from '../../core/layout/section-state';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { Alert } from '../../shared/ui/alert/alert';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { Icon, IconName } from '../../shared/ui/icon/icon';
import { SearchBox } from '../../shared/ui/search-box/search-box';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { SearchFinder, SearchGroup } from './search-finder';
import { SEARCH_SCOPES, searchHint } from './search-scopes';

/** One letter matches almost everything, so the lists are read from the second one on. */
const SHORTEST = 2;

interface Place {
  readonly name: string;
  readonly section: string;
  readonly icon: IconName;
  readonly link: string;
}

/**
 * Search across the lists the person may open, and the pages of the app by name. It asks the same endpoints the lists use, a few rows of
 * each, after a pause in typing; a newer search cancels the one before it.
 */
@Component({
  selector: 'app-search-panel',
  imports: [Alert, Dialog, Icon, RouterLink, SearchBox, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog title="Search" (closed)="closed.emit()">
      <div class="stack">
        <app-search-box
          [label]="hint()"
          placeholder="A name or a number"
          [value]="text()"
          (searched)="text.set($event)"
        />
        <div class="results" aria-live="polite" [attr.aria-busy]="results.isLoading()">
          @if (!asked()) {
            <p class="text-muted">{{ covers() }}</p>
          } @else if (results.isLoading() && !groups()) {
            <app-skeleton variant="card" [lines]="4" label="Searching" />
          } @else {
            @if (failed()) {
              <app-alert tone="warning" title="Some lists could not be searched">
                What was found in the others is below. Search again in a moment.
              </app-alert>
            }
            @for (group of shown(); track group.scope.key) {
              <section>
                <div class="results__head">
                  <h3 class="results__title">{{ group.scope.heading }}</h3>
                  @if (group.scope.list && group.total > group.hits.length) {
                    <a
                      class="text-link"
                      [routerLink]="group.scope.list"
                      [queryParams]="{ search: asked() }"
                      [attr.aria-label]="'See all ' + group.total + ', ' + group.scope.heading"
                    >
                      See all {{ group.total }}
                    </a>
                  }
                </div>
                <ul class="pick-list">
                  @for (hit of group.hits; track $index) {
                    <li>
                      <a class="pick" [routerLink]="hit.link">
                        <span class="pick__icon"><app-icon [name]="group.scope.icon" /></span>
                        <span>
                          <span class="pick__title">{{ hit.title }}</span>
                          @if (hit.sub) {
                            <span class="pick__sub">{{ hit.sub }}</span>
                          }
                        </span>
                        <app-icon name="chevron-right" [size]="18" />
                      </a>
                    </li>
                  }
                </ul>
              </section>
            }
            @if (places().length > 0) {
              <section>
                <div class="results__head"><h3 class="results__title">Pages</h3></div>
                <ul class="pick-list">
                  @for (place of places(); track place.link) {
                    <li>
                      <a class="pick" [routerLink]="place.link">
                        <span class="pick__icon"><app-icon [name]="place.icon" /></span>
                        <span>
                          <span class="pick__title">{{ place.name }}</span>
                          @if (place.section !== place.name) {
                            <span class="pick__sub">{{ place.section }}</span>
                          }
                        </span>
                        <app-icon name="chevron-right" [size]="18" />
                      </a>
                    </li>
                  }
                </ul>
              </section>
            }
            @if (nothing()) {
              <div>
                <p class="results__title">Nothing matches “{{ asked() }}”</p>
                <p class="text-muted">Check the spelling, or try part of a name or a number.</p>
              </div>
            }
          }
        </div>
      </div>
    </app-dialog>
  `,
  styles: `
    :host {
      display: contents;
    }
    .results {
      display: grid;
      gap: var(--space-5);
    }
    .results[aria-busy='true'] {
      opacity: 0.7;
    }
    .results__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 32px;
      margin-bottom: 6px;
    }
    .results__title {
      font-size: var(--text-md);
      font-weight: 600;
    }
  `,
})
export class SearchPanel {
  readonly closed = output<void>();
  private readonly session = inject(SessionState);
  private readonly section = inject(SectionState);
  private readonly finder = inject(SearchFinder);

  private readonly scopes = SEARCH_SCOPES.filter((scope) => this.session.can(scope.permission));
  protected readonly hint = computed(() =>
    searchHint((permission) => this.session.can(permission)),
  );
  /** What the search looks through, in words: "It looks in projects, purchase orders and stock." */
  protected readonly covers = computed(() => {
    const names = this.scopes.map((scope) => (scope.short ?? scope.heading).toLowerCase());
    const last = names.pop();
    if (!last) return 'Type the name of a page to open it.';
    return `Type a name or a number. It looks in ${names.length > 0 ? `${names.join(', ')} and ${last}` : last}, and finds pages by name.`;
  });

  protected readonly text = signal('');
  /** The text in use, or empty while it is still too short. */
  protected readonly asked = computed(() => {
    const text = this.text().trim();
    return text.length >= SHORTEST ? text : '';
  });
  protected readonly results = rxResource({
    params: () => this.asked() || undefined,
    stream: ({ params }) =>
      forkJoin(this.scopes.map((scope) => this.finder.find(scope, params))).pipe(
        defaultIfEmpty<SearchGroup[], SearchGroup[]>([]),
      ),
  });
  protected readonly groups = computed(() =>
    this.results.hasValue() ? this.results.value() : null,
  );
  protected readonly shown = computed(() =>
    (this.groups() ?? []).filter((group) => group.hits.length > 0),
  );
  protected readonly failed = computed(() => (this.groups() ?? []).some((group) => group.failed));

  /** Every page of the menu the person may open, under the name its place has in their menu, and the one behind the bell. */
  private readonly allPlaces = computed<readonly Place[]>(() => [
    ...this.section.sections().flatMap((section) =>
      section.pages.map((page) => ({
        name: page.label,
        section: sectionEntry(section).label,
        icon: page.icon,
        link: page.link,
      })),
    ),
    ...(this.session.can(Permission.notificationsRead)
      ? [{ name: 'Notifications', section: 'Today', icon: 'bell' as const, link: '/notifications' }]
      : []),
  ]);
  protected readonly places = computed(() => {
    const wanted = this.asked().toLowerCase();
    if (!wanted) return [];
    return this.allPlaces().filter((place) =>
      `${place.name} ${place.section}`.toLowerCase().includes(wanted),
    );
  });

  protected readonly nothing = computed(
    () =>
      this.groups() !== null &&
      !this.failed() &&
      this.shown().length === 0 &&
      this.places().length === 0,
  );
}

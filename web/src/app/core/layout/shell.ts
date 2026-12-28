import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  DestroyRef,
  ElementRef,
  OutputRef,
  Type,
  ViewContainerRef,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationSkipped,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { distinctUntilChanged, filter, map } from 'rxjs';
import { NotificationBell } from '../../features/collaboration/notification-bell';
import { NeedsActionState } from '../../features/needs-action/needs-action-state';
import { searchHint } from '../../features/search/search-scopes';
import { formatDateWithWeekday, todayIn } from '../../shared/presentation/business-time';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import { ToastHost } from '../../shared/ui/toast-host/toast-host';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { pathOf } from '../navigation/address';
import { phoneBar } from '../session/roles';
import { SessionState } from '../session/session-state';
import { NavEntry, RECORD_PERMISSIONS, currentEntry, phoneBarOf, sectionEntry } from './navigation';
import { PageTitleState } from './page-title-state';
import { SectionState } from './section-state';
import { UserMenu } from './user-menu';

/** A panel the frame opens over the page. */
interface FramePanel {
  readonly closed: OutputRef<void>;
}

/** A phone's bottom bar has five places; Record takes the middle one from anyone who can record something. */
const PHONE_PLACES = 5;

/**
 * The frame around every signed-in page. On a wide screen: a side rail with the six places of the menu and the person's account, and a
 * top bar with search, the date, notifications and Record. On a phone: the page's title and way back at the top, and a bottom bar with
 * the places their role uses most. While a new password is required it stays minimal (no navigation), so the person can only do the one
 * thing asked of them. "Today" carries a badge with how many things wait on the person: read once when the shell starts and again when
 * the browser tab becomes visible (no timer).
 */
@Component({
  selector: 'app-shell',
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    Button,
    Icon,
    UserMenu,
    ToastHost,
    NotificationBell,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly session = inject(SessionState);
  protected readonly viewport = inject(Viewport);
  protected readonly pageTitle = inject(PageTitleState);
  protected readonly section = inject(SectionState);
  protected readonly waiting = inject(NeedsActionState);
  private readonly router = inject(Router);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  protected readonly minimal = computed(() => this.session.mustChangePassword());
  protected readonly canRecord = computed(() =>
    this.session.hasAnyPermission(...RECORD_PERMISSIONS),
  );
  protected readonly entries = computed(() => this.section.sections().map(sectionEntry));
  protected readonly current = computed(() => currentEntry(this.entries(), this.section.path()));
  protected readonly phone = computed(() =>
    phoneBarOf(
      this.section.sections(),
      phoneBar(this.session.roles()),
      this.canRecord() ? PHONE_PLACES - 1 : PHONE_PLACES,
    ),
  );
  protected readonly phoneCurrent = computed(() =>
    currentEntry(this.phone().bar, this.section.path()),
  );
  /** Record sits in the middle of the bar, however many places are on it. */
  protected readonly middle = computed(() => Math.ceil(this.phone().bar.length / 2));
  protected readonly hint = computed(() =>
    searchHint((permission) => this.session.can(permission)),
  );
  /** "Mon, 28 Dec 2026" where the company works. Read again on every page, so a screen left open overnight is right at the next step. */
  protected readonly today = computed(() => {
    this.section.path();
    return formatDateWithWeekday(todayIn(this.session.timeZoneId()));
  });

  private readonly container = inject(ViewContainerRef);
  private panel: ComponentRef<FramePanel> | null = null;
  private gone = false;

  constructor() {
    // The badge's first read, once the navigation shows (not while a new password is required).
    effect(() => {
      if (!this.minimal() && this.waiting.applies()) untracked(() => this.waiting.refresh());
    });
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => (this.gone = true));
    this.waiting.refreshWhenVisible(destroyRef);

    // Following a link in a panel closes it, also when it leads to the page behind it, where nothing else would change.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd || event instanceof NavigationSkipped),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.closePanel());

    // After moving to another page, start the page at its content so keyboard and screen reader users are not left behind.
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map((event) => pathOf(event.urlAfterRedirects)),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.main().nativeElement.focus({ preventScroll: true }));
  }

  /** "Today, 6 waiting" for the entry with the badge while something waits; otherwise its visible words are its name. */
  protected accessibleName(item: NavEntry): string | null {
    const count = this.waiting.count();
    return item.showsWaitingCount && count > 0 ? `${item.label}, ${count} waiting` : null;
  }

  protected openSearch(): Promise<void> {
    return this.open(() => import('../../features/search/search-panel').then((m) => m.SearchPanel));
  }

  protected openRecord(): Promise<void> {
    return this.open(() => import('../../features/record/record-panel').then((m) => m.RecordPanel));
  }

  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }

  /** Opens a panel over the page, one at a time; its code is fetched on the first use. */
  private async open(load: () => Promise<Type<FramePanel>>): Promise<void> {
    if (this.panel) return;
    const type = await load();
    if (this.panel || this.gone) return;
    const panel = this.container.createComponent(type);
    this.panel = panel;
    panel.instance.closed.subscribe(() => this.closePanel());
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }
}

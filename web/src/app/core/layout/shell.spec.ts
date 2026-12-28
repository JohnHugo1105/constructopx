import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By, Title } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { buttonNamed, flushMicrotasks, settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { leaveGuard } from '../navigation/leave-guard';
import { LeavePrompt, protectUnsavedWork } from '../navigation/unsaved-work';
import { Permission } from '../session/permissions';
import { SessionState } from '../session/session-state';
import { Shell } from './shell';

@Component({
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-page-header title="Projects" /><p>Project list</p>',
})
class ProjectsPage {
  readonly unsaved = signal(false);
  readonly canLeave = protectUnsavedWork(this.unsaved);
}

@Component({
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-page-header title="Users" />',
})
class UsersPage {}

/** A record one level down: it says where the way back leads. */
@Component({
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template:
    '<app-page-header title="Purchase order" backLabel="All orders" backLink="/purchasing" />',
})
class OrderPage {}

@Component({
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-page-header title="Purchase orders" />',
})
class OrdersPage {}

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

interface Options {
  readonly phone?: boolean;
  /** Where the person starts; the project list unless a test needs another page. */
  readonly at?: string;
  readonly permissions?: readonly string[];
  readonly mustChangePassword?: boolean;
}

async function open(options: Options = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: '',
          component: Shell,
          children: [
            { path: 'projects', component: ProjectsPage, canDeactivate: [leaveGuard] },
            { path: 'admin/users', component: UsersPage },
            { path: 'purchasing', component: OrdersPage },
            { path: 'purchasing/orders/7', component: OrderPage },
            { path: 'receiving', component: Blank },
            { path: 'today', component: Blank },
            { path: 'change-password', component: Blank },
          ],
        },
        { path: 'sign-in', component: Blank },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: Viewport,
        useValue: { isTablet: signal(!options.phone), isDesktop: signal(!options.phone) },
      },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  await signInForTest(TestBed.inject(SessionState), backend, {
    ...(options.permissions ? { roles: ['Custom'], permissions: options.permissions } : {}),
    mustChangePassword: options.mustChangePassword ?? false,
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(
    options.mustChangePassword ? '/change-password' : (options.at ?? '/projects'),
  );
  await settle(harness.fixture);
  return {
    harness,
    backend,
    root: harness.fixture.nativeElement as HTMLElement,
    router: TestBed.inject(Router),
  };
}

const mainNav = (root: HTMLElement) => root.querySelector<HTMLElement>('nav[aria-label="Main"]');
const COUNT = '/api/needs-action/count';
const todayLink = (root: HTMLElement) =>
  mainNav(root)!.querySelector<HTMLAnchorElement>('a[href="/today"]')!;
/** Search and Record open in a panel whose code is fetched on the first use. */
const panelOpened = async (harness: RouterTestingHarness, selector: string) => {
  const root = harness.fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(root.querySelector(selector)).not.toBeNull(), 4000);
  await settle(harness.fixture);
  return root.querySelector<HTMLElement>(selector)!;
};

describe('Shell on a wide screen', () => {
  it('shows a rail with the six places of the menu, under the product and the company', async () => {
    const { root } = await open();

    expect(root.querySelector('.bottom-nav')).toBeNull();
    expect(texts(mainNav(root)!, 'a')).toEqual([
      'Today',
      'Projects',
      'Money',
      'People',
      'Stock',
      'Company',
    ]);
    expect(text(root, '.brand__name')).toBe('ConstructOPX');
    expect(text(root, '.brand__company')).toBe('Acme Builders');
  });

  it('marks the current section for assistive technology', async () => {
    const { root } = await open();

    const current = mainNav(root)!.querySelector('[aria-current="page"]');
    expect(current?.textContent?.trim()).toBe('Projects');
  });

  it('keeps the section marked on a record, and leads back from it by name', async () => {
    const { root } = await open({ at: '/purchasing/orders/7' });

    expect(texts(mainNav(root)!, '[aria-current="page"]')).toEqual(['Money']);
    expect(text(root, 'h1')).toBe('Purchase order');
    expect(buttonNamed(root, 'All orders').getAttribute('href')).toBe('/purchasing');
    expect(root.querySelector('nav[aria-label="Money"]')).toBeNull();
  });

  it('heads a list with its section’s name and tabs, while the browser tab names the list', async () => {
    const { root } = await open({ at: '/purchasing' });

    expect(text(root, 'h1')).toBe('Money');
    expect(texts(root, 'nav[aria-label="Money"] a')).toContain('Subcontracts');
    expect(texts(root, 'nav[aria-label="Money"] [aria-current="page"]')).toEqual(['Orders']);
    expect(TestBed.inject(Title).getTitle()).toBe('Purchase orders - Acme Builders');
  });

  it('hides sections the person cannot use, instead of greying them out', async () => {
    const { root } = await open({
      permissions: [Permission.projectsRead, Permission.inventoryRead],
    });

    expect(texts(mainNav(root)!, 'a')).toEqual(['Projects', 'Stock']);
    expect(
      root.querySelectorAll('[aria-disabled="true"], a[disabled], button[disabled]'),
    ).toHaveLength(0);
  });

  it('shows an Activity log entry to someone who can only read it', async () => {
    const { root } = await open({ permissions: [Permission.projectsRead, Permission.auditRead] });

    expect(texts(mainNav(root)!, 'a')).toEqual(['Projects', 'Activity log']);
  });

  it('names the page in its heading and in the browser tab, and follows the person to the next page', async () => {
    const { harness, root, router } = await open({
      permissions: [Permission.projectsRead, Permission.usersManage],
    });
    expect(text(root, 'h1')).toBe('Projects');
    expect(TestBed.inject(Title).getTitle()).toBe('Projects - Acme Builders');

    await router.navigateByUrl('/admin/users');
    await settle(harness.fixture);

    expect(text(root, 'h1')).toBe('Users');
    expect(TestBed.inject(Title).getTitle()).toBe('Users - Acme Builders');
  });

  it('offers search and Record at the top of every page, and Record only to someone who records something', async () => {
    const { root } = await open();
    expect(text(root, '.header .find')).toBe('Search orders, bills, people');
    expect(buttonNamed(root.querySelector('.header')!, 'Record')).toBeTruthy();

    TestBed.resetTestingModule();
    const viewer = await open({ permissions: [Permission.projectsRead, Permission.costsRead] });
    expect(text(viewer.root, '.header .find')).toBe('Search projects');
    expect(texts(viewer.root, '.header button')).not.toContain('Record');
  });

  it('opens Record over the page, and closes it again', async () => {
    const { harness, root } = await open();

    buttonNamed(root.querySelector('.header')!, 'Record').click();
    const panel = await panelOpened(harness, 'app-record-panel');
    expect(text(panel, 'h2')).toBe('What do you want to record?');

    panel.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
    await settle(harness.fixture);
    expect(root.querySelector('app-record-panel')).toBeNull();
  });

  it('closes Search when it leads to the page behind it, where nothing else would change', async () => {
    const { harness, root, router } = await open();
    const findOn = async (url: string) => {
      root.querySelector<HTMLButtonElement>('.find')!.click();
      await panelOpened(harness, 'app-search-panel');
      await router.navigateByUrl(url);
      await settle(harness.fixture);
      expect(root.querySelector('app-search-panel')).toBeNull();
    };

    await findOn('/projects?search=river');
    // The very same address is no navigation at all.
    await findOn('/projects?search=river');
  });

  it('has exactly one top-level heading, the page title', async () => {
    const { root } = await open();

    expect(root.querySelectorAll('h1')).toHaveLength(1);
  });

  it('lets a keyboard user skip the navigation', async () => {
    const { root } = await open();

    const skip = root.querySelector<HTMLAnchorElement>('.skip-link')!;
    expect(skip.textContent?.trim()).toBe('Skip to main content');
    skip.click();

    expect(document.activeElement).toBe(root.querySelector('#main'));
  });
});

describe('Shell on a phone', () => {
  it('shows a bottom bar with the role’s main places and Record in the middle, and no rail', async () => {
    const { root } = await open({ phone: true });

    expect(root.querySelector('.rail')).toBeNull();
    expect(texts(mainNav(root)!, 'a, button')).toEqual([
      'Today',
      'Projects',
      'Record',
      'Money',
      'People',
    ]);
    expect(mainNav(root)!.querySelectorAll('li')).toHaveLength(5);
  });

  it('gives a person who records nothing the whole bar', async () => {
    const { root } = await open({
      phone: true,
      permissions: [Permission.projectsRead, Permission.inventoryRead],
    });

    expect(texts(mainNav(root)!, 'a, button')).toEqual(['Projects', 'Stock']);
  });

  it('lists the places with no room on the bar in the account menu, so none is lost', async () => {
    const { harness, root, router } = await open({ phone: true });

    const trigger = root.querySelector<HTMLButtonElement>('app-user-menu button')!;
    expect(trigger.getAttribute('aria-label')).toBe('Account and other pages');
    trigger.click();
    await settle(harness.fixture);
    expect(texts(root, '.menu__panel .menu__item')).toEqual([
      'Stock',
      'Company',
      'Change password',
      'Sign out',
    ]);

    buttonNamed(root.querySelector('.menu__panel')!, 'Stock').click();
    await settle(harness.fixture);
    // The section opens on its first list.
    expect(router.url).toBe('/receiving');
  });

  it('names the page in the bar at the top, the only heading, and leads back from a record', async () => {
    const { harness, root, router } = await open({ phone: true, at: '/purchasing/orders/7' });

    expect(texts(root, 'h1')).toEqual(['Purchase order']);
    const back = root.querySelector<HTMLAnchorElement>('.header a[aria-label="All orders"]')!;
    back.click();
    await settle(harness.fixture);

    expect(router.url).toBe('/purchasing');
    expect(texts(root, 'h1')).toEqual(['Money']);
    expect(root.querySelector('.header a[aria-label="All orders"]')).toBeNull();
  });

  it('opens Search from the bar at the top', async () => {
    const { harness, root } = await open({ phone: true });

    root.querySelector<HTMLButtonElement>('.header button[aria-label="Search"]')!.click();
    const panel = await panelOpened(harness, 'app-search-panel');

    expect(text(panel, 'h2')).toBe('Search');
  });
});

describe('Shell Today badge', () => {
  it('reads the count once when the shell starts, and shows no badge while nothing waits', async () => {
    const { harness, backend, root } = await open();

    backend.expectOne(COUNT).flush({ total: 0 });
    await settle(harness.fixture);

    expect(root.querySelector('.nav-badge')).toBeNull();
    expect(todayLink(root).getAttribute('aria-label')).toBeNull();
    expect(todayLink(root).textContent?.trim()).toBe('Today');
  });

  it('shows how many things wait, with the number in the link’s accessible name', async () => {
    const { harness, backend, root } = await open();

    backend.expectOne(COUNT).flush({ total: 6 });
    await settle(harness.fixture);

    expect(text(todayLink(root), '.nav-badge')).toBe('6');
    expect(todayLink(root).querySelector('.nav-badge')!.getAttribute('aria-hidden')).toBe('true');
    expect(todayLink(root).getAttribute('aria-label')).toBe('Today, 6 waiting');
    expect(root.querySelectorAll('.nav-badge')).toHaveLength(1);
  });

  it('caps the badge at 99+ but says the real number to assistive technology', async () => {
    const { harness, backend, root } = await open();

    backend.expectOne(COUNT).flush({ total: 132 });
    await settle(harness.fixture);

    expect(text(todayLink(root), '.nav-badge')).toBe('99+');
    expect(todayLink(root).getAttribute('aria-label')).toBe('Today, 132 waiting');
  });

  it('shows the badge on the phone bottom bar too', async () => {
    const { harness, backend, root } = await open({ phone: true });

    backend.expectOne(COUNT).flush({ total: 3 });
    await settle(harness.fixture);

    expect(text(todayLink(root), '.nav-badge')).toBe('3');
    expect(todayLink(root).getAttribute('aria-label')).toBe('Today, 3 waiting');
  });

  it('keeps the bottom bar’s label styling off the badge, so the pill stays a centred one-line pill', async () => {
    const { harness, backend, root } = await open({ phone: true });
    backend.expectOne(COUNT).flush({ total: 3 });
    await settle(harness.fixture);

    const link = todayLink(root);
    const badge = getComputedStyle(link.querySelector('.nav-badge')!);
    const label = getComputedStyle(link.querySelector('.bottom-nav__label')!);

    // The label's rule (a clamped two-line box) must not reach the badge, which centres its digit with inline-flex and line-height 1.
    expect([badge.display, badge.lineHeight, badge.justifyContent, badge.alignItems]).toEqual([
      'inline-flex',
      '1',
      'center',
      'center',
    ]);
    expect(label.display).not.toBe('inline-flex');
    expect(label.lineHeight).toBe('1.2');
  });

  it('never asks for someone whose role acts on nothing on that page', async () => {
    const { backend, root } = await open({
      permissions: [Permission.projectsRead, Permission.inventoryRead, Permission.actionsRead],
    });

    backend.expectNone(COUNT);
    expect(mainNav(root)!.querySelector('a[href="/today"]')).toBeNull();
  });

  it('reads the count again when the browser tab becomes visible, but not within 30 seconds of the last read', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T08:00:00Z'));
    const { harness, backend, root } = await open();
    backend.expectOne(COUNT).flush({ total: 1 });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    backend.expectNone(COUNT);

    vi.setSystemTime(Date.now() + 31_000);
    document.dispatchEvent(new Event('visibilitychange'));
    backend.expectOne(COUNT).flush({ total: 4 });
    await settle(harness.fixture);

    expect(text(todayLink(root), '.nav-badge')).toBe('4');
    vi.useRealTimers();
  });
});

describe('Shell while a new password is required', () => {
  it('shows no navigation, only the way to sign out', async () => {
    const { harness, root, backend } = await open({ mustChangePassword: true });

    backend.expectNone(COUNT);
    expect(mainNav(root)).toBeNull();
    expect(root.querySelector('.rail')).toBeNull();
    expect(root.querySelector('.shell--minimal')).not.toBeNull();

    root.querySelector<HTMLButtonElement>('app-user-menu button')!.click();
    await settle(harness.fixture);
    expect(texts(root, '.menu__panel .menu__item')).toEqual(['Sign out']);
  });
});

describe('Shell user menu', () => {
  it('shows who is signed in, with roles and company', async () => {
    const { harness, root } = await open();

    const trigger = root.querySelector<HTMLButtonElement>('app-user-menu button')!;
    expect(trigger.getAttribute('aria-label')).toBe('Ana Reyes, account menu');
    expect(text(trigger, '.avatar')).toBe('AR');
    trigger.click();
    await settle(harness.fixture);

    expect(text(root, '.menu__title')).toBe('Ana Reyes');
    expect(texts(root, '.menu__meta')).toEqual(['Administrator', 'Acme Builders']);
    expect(texts(root, '.menu__panel .menu__item')).toEqual(['Change password', 'Sign out']);
    expect(
      buttonNamed(root.querySelector('.menu__panel')!, 'Change password').getAttribute('href'),
    ).toBe('/change-password');
  });

  it('signs out on the server, then goes to sign-in', async () => {
    const { harness, backend, root, router } = await open();
    root.querySelector<HTMLButtonElement>('app-user-menu button')!.click();
    await settle(harness.fixture);

    buttonNamed(root, 'Sign out').click();
    await settle(harness.fixture);
    backend
      .expectOne('/api/identity/sign-out')
      .flush(null, { status: 204, statusText: 'No Content' });
    await flushMicrotasks(8);
    await harness.fixture.whenStable();

    expect(TestBed.inject(SessionState).isSignedIn()).toBe(false);
    expect(router.url).toBe('/sign-in?reason=signed-out');
  });

  it('allows Stay before sign-out and skips the leave guard only after confirmed sign-out', async () => {
    const { harness, backend, root, router } = await open();
    const prompt = TestBed.inject(LeavePrompt);
    const protectedPage = harness.fixture.debugElement.query(By.directive(ProjectsPage))
      .componentInstance as ProjectsPage;
    protectedPage.unsaved.set(true);
    const clickSignOut = async () => {
      const trigger = root.querySelector<HTMLButtonElement>('app-user-menu button')!;
      if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
      await settle(harness.fixture);
      buttonNamed(root, 'Sign out').click();
      await settle(harness.fixture);
    };

    await clickSignOut();
    expect(prompt.reason()).toBe('sign-out');
    prompt.answer(false);
    await settle(harness.fixture);
    backend.expectNone('/api/identity/sign-out');
    expect(TestBed.inject(SessionState).isSignedIn()).toBe(true);
    expect(router.url).toBe('/projects');

    await clickSignOut();
    prompt.answer(true);
    await settle(harness.fixture);
    backend
      .expectOne('/api/identity/sign-out')
      .flush(null, { status: 204, statusText: 'No Content' });
    await flushMicrotasks(8);
    await harness.fixture.whenStable();

    expect(router.url).toBe('/sign-in?reason=signed-out');
    expect(prompt.open()).toBe(false);
  });

  it('stays signed in and says so when sign-out could not reach the server', async () => {
    const { harness, backend, root, router } = await open();
    root.querySelector<HTMLButtonElement>('app-user-menu button')!.click();
    await settle(harness.fixture);

    buttonNamed(root, 'Sign out').click();
    await settle(harness.fixture);
    backend
      .expectOne('/api/identity/sign-out')
      .flush(null, { status: 0, statusText: 'Unknown Error' });
    await flushMicrotasks(8);
    await settle(harness.fixture);

    expect(TestBed.inject(SessionState).isSignedIn()).toBe(true);
    expect(router.url).toBe('/projects');
    expect(text(root, '.toast__message')).toBe(
      "We couldn't sign you out. Check your connection and try again.",
    );
  });
});

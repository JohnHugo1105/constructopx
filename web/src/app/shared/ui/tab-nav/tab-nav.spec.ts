import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TabLink, TabNav, tabsOutOfView } from './tab-nav';

const TABS: readonly TabLink[] = [
  { label: 'Overview', link: ['/p', '1'], exact: true },
  { label: 'Budget', link: ['/p', '1', 'budget'] },
  { label: 'Costs', link: ['/p', '1', 'costs'] },
];

@Component({
  imports: [TabNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-tab-nav label="Project sections" [tabs]="tabs" />`,
})
class Host {
  readonly tabs = TABS;
}

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

async function openAt(url: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'p/:id', component: Host },
        { path: 'p/:id/budget', component: Host },
        { path: 'p/:id/costs', component: Blank },
      ]),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  return harness.routeNativeElement as HTMLElement;
}

describe('TabNav', () => {
  it('names the row and lists each tab as a link', async () => {
    const root = await openAt('/p/1');

    expect(root.querySelector('nav')!.getAttribute('aria-label')).toBe('Project sections');
    expect(Array.from(root.querySelectorAll('a')).map((link) => link.textContent!.trim())).toEqual([
      'Overview',
      'Budget',
      'Costs',
    ]);
    expect(root.querySelector('a')!.getAttribute('href')).toBe('/p/1');
  });

  it('marks only the tab the person is on as the current page, and the first tab only on its exact link', async () => {
    const root = await openAt('/p/1/budget');

    const current = Array.from(root.querySelectorAll('a[aria-current="page"]')).map((link) => link.textContent!.trim());
    expect(current).toEqual(['Budget']);
  });

  it('marks the first tab when its own link is open', async () => {
    const root = await openAt('/p/1');

    const current = Array.from(root.querySelectorAll('a[aria-current="page"]')).map((link) => link.textContent!.trim());
    expect(current).toEqual(['Overview']);
  });
});

describe('tabsOutOfView', () => {
  const boxes = [
    { left: 0, width: 80 },
    { left: 80, width: 80 },
    { left: 160, width: 80 },
    { left: 240, width: 80 },
  ];

  it('lists the tabs that do not fit in the visible stretch, so each is still one tap away', () => {
    expect(tabsOutOfView(boxes, 0, 200)).toEqual([2, 3]);
    expect(tabsOutOfView(boxes, 0, 400)).toEqual([]);
  });

  it('counts a tab cut off at either edge as out of view once the row has scrolled', () => {
    expect(tabsOutOfView(boxes, 100, 200)).toEqual([0, 1, 3]);
  });
});

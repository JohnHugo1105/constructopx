import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TabLink, TabNav, tabsThatWait } from './tab-nav';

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

describe('tabsThatWait', () => {
  const widths = [80, 80, 80, 80];

  it('hides nothing while every tab fits, or while nothing can be measured', () => {
    expect(tabsThatWait(widths, 320, 0)).toEqual([]);
    expect(tabsThatWait([0, 0, 0], 0, 0)).toEqual([]);
  });

  it('keeps the first tabs and leaves room for the button that opens the rest', () => {
    // 300 less the button leaves room for two of the four.
    expect(tabsThatWait(widths, 300, 0)).toEqual([2, 3]);
  });

  it('always keeps the open tab in the row, whatever its place', () => {
    expect(tabsThatWait(widths, 300, 3)).toEqual([1, 2]);
  });

  it('shows the open tab alone when there is room for only one', () => {
    expect(tabsThatWait(widths, 180, 2)).toEqual([0, 1, 3]);
  });

  it('fills the row from the start while no tab is open', () => {
    expect(tabsThatWait(widths, 300, -1)).toEqual([2, 3]);
  });
});

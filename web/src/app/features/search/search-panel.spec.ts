import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { SearchFinder, SearchGroup, SearchHit } from './search-finder';
import { SearchPanel } from './search-panel';
import { SearchScope } from './search-scopes';

const hits = (count: number): SearchHit[] =>
  Array.from({ length: count }, (_, index) => ({
    title: `Hit ${index + 1}`,
    sub: '',
    link: ['/projects', `p${index + 1}`],
  }));

type Answer = Partial<Omit<SearchGroup, 'scope'>>;

async function open(
  answers: Partial<Record<SearchScope['key'], Answer>> = {},
  permissions?: readonly string[],
) {
  const find = vi.fn((scope: SearchScope, words: string): Observable<SearchGroup> => {
    void words;
    return of({ scope, hits: [], total: 0, failed: false, ...answers[scope.key] });
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SearchFinder, useValue: { find } },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    permissions ? { roles: ['Custom'], permissions } : {},
  );
  const fixture = TestBed.createComponent(SearchPanel);
  await settle(fixture);
  const root = fixture.nativeElement as HTMLElement;
  /** Types and presses Enter, which searches without waiting for the pause. */
  const search = async (words: string) => {
    const box = root.querySelector<HTMLInputElement>('app-search-box input')!;
    box.value = words;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle(fixture);
  };
  return { fixture, root, find, search };
}

const headings = (root: HTMLElement) => texts(root, 'h3.results__title');
const pagesFound = (root: HTMLElement) =>
  texts(
    Array.from(root.querySelectorAll('section')).find(
      (section) => text(section, 'h3') === 'Pages',
    ) ?? document.createElement('div'),
    '.pick__title',
  );

describe('SearchPanel', () => {
  it('says what it looks through before anything is typed, and reads nothing yet', async () => {
    const { root, find, search } = await open({}, [
      Permission.projectsRead,
      Permission.inventoryRead,
      Permission.receivingRecord,
    ]);

    expect(text(root, '.results')).toBe(
      'Type a name or a number. It looks in projects, deliveries to come and stock, and finds pages by name.',
    );
    // One letter matches almost everything.
    await search('r');
    expect(find).not.toHaveBeenCalled();
  });

  it('asks only the lists the person may open', async () => {
    const { find, search } = await open({}, [Permission.projectsRead, Permission.inventoryRead]);

    await search('hammer');

    expect(find.mock.calls.map(([scope, words]) => [scope.key, words])).toEqual([
      ['projects', 'hammer'],
      ['stock', 'hammer'],
    ]);
  });

  it('shows the lists that found something, with a way to every match when there are more', async () => {
    const { root, search } = await open({
      projects: { hits: hits(1), total: 1 },
      orders: { hits: hits(4), total: 9 },
      // Client bills have no list that opens with a search, so nothing is promised.
      bills: { hits: hits(4), total: 7 },
    });

    await search('river');

    expect(headings(root)).toEqual(['Projects', 'Purchase orders', 'Client bills']);
    const more = Array.from(root.querySelectorAll<HTMLAnchorElement>('.results__head a'));
    expect(more.map((link) => text(link.parentElement!, 'a'))).toEqual(['See all 9']);
    expect(more[0]!.getAttribute('href')).toBe('/purchasing?search=river');
  });

  it('finds pages by their own name or by the name of their place in the menu', async () => {
    const { root, search } = await open();

    await search('payroll');
    expect(pagesFound(root)).toContain('Payroll');

    await search('people');
    expect(pagesFound(root)).toEqual(expect.arrayContaining(['Workers', 'Payroll']));

    await search('tasks');
    expect(pagesFound(root)).toEqual(['Tasks']);
  });

  it('names a place as this person’s menu does', async () => {
    const { root, search } = await open({}, [Permission.workforceRead]);

    // Their menu has "Workers" and no "People".
    await search('people');
    expect(pagesFound(root)).toEqual([]);
    await search('workers');
    expect(pagesFound(root)).toEqual(['Workers']);
    expect(root.querySelector('.pick__sub')).toBeNull();
  });

  it('says when a list could not be searched, and never calls that nothing', async () => {
    const { root, search } = await open({ orders: { failed: true } });

    await search('zzz');

    expect(text(root, '.alert__title')).toBe('Some lists could not be searched');
    expect(root.textContent).not.toContain('Nothing matches');
  });

  it('says plainly when nothing matches', async () => {
    const { root, search } = await open();

    await search('zzz');

    expect(root.textContent).toContain('Nothing matches “zzz”');
  });

  it('still opens pages for someone who can read none of the lists', async () => {
    const { root, find, search } = await open({}, [Permission.shopManage]);
    expect(text(root, '.results')).toBe('Type the name of a page to open it.');

    await search('shop');
    expect(pagesFound(root)).toEqual(['Shop']);

    await search('zzz');
    expect(root.textContent).toContain('Nothing matches “zzz”');
    expect(find).not.toHaveBeenCalled();
  });
});

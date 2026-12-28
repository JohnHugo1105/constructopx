import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { PagedResult } from '../../core/api/paged-result';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts } from '../../testing/dom';
import { VIEWER_PERMISSIONS, pageOf, signInForTest } from '../../testing/session-fixture';
import { HR_PERMISSIONS, annex, listItem, riverside, validationError } from './workforce.fixtures';
import { WorkforceApi } from './workforce-api';
import { WorkerListItem, WorkerListParams } from './workforce.models';
import { WorkersPage } from './workers-page';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const ana = listItem({
  id: 'w5',
  employeeNumber: 'W-005',
  fullName: 'Ana Bautista',
  designation: 'Helper',
});
const juan = listItem({ id: 'w1' });
const lito = listItem({
  id: 'w9',
  employeeNumber: 'W-100',
  fullName: 'Lito Navarro',
  designation: 'Mason',
  status: 'OnLeave',
  currentProjectId: null,
  currentProjectName: null,
});

interface Options {
  readonly url?: string;
  readonly items?: readonly WorkerListItem[];
  readonly permissions?: readonly string[];
  readonly assignMany?: Mock<Call>;
}

async function open(options: Options = {}) {
  const list = vi.fn((params: WorkerListParams): Observable<PagedResult<WorkerListItem>> => {
    void params;
    return of(pageOf(options.items ?? [ana, juan, lito]));
  });
  const assignMany = options.assignMany ?? stub(() => of([]));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'workers', component: WorkersPage },
        { path: 'workers/new', component: Blank },
        { path: 'workers/:id', component: Blank },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: WorkforceApi,
        useValue: { list, assignMany, projectChoices: () => of([riverside, annex]) },
      },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.permissions ? { roles: ['Custom'], permissions: options.permissions } : {},
  );
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? '/workers', WorkersPage);
  await settle(harness.fixture);
  return {
    harness,
    root: harness.fixture.nativeElement as HTMLElement,
    list,
    assignMany,
    router: TestBed.inject(Router),
  };
}

const rowsOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('[aria-labelledby="workers-heading"] .rows > li'));
const tick = (root: HTMLElement, name: string) =>
  rowsOf(root)
    .find((row) => row.textContent?.includes(name))!
    .querySelector<HTMLInputElement>('input.tick')!
    .click();
/** The rows turn into tick boxes, to post several people together. */
async function startPicking(root: HTMLElement, harness: RouterTestingHarness): Promise<void> {
  buttonNamed(root, 'Post several to a project').click();
  await settle(harness.fixture);
}
/** The ticked workers are posted from the bar at the bottom of the page. */
async function postTicked(root: HTMLElement, harness: RouterTestingHarness): Promise<void> {
  await settle(harness.fixture);
  buttonNamed(root.querySelector('.action-bar')!, 'Post to a project').click();
  await settle(harness.fixture);
}

describe('WorkersPage', () => {
  it('shows who each worker is, where they are posted and any state worth saying, and no pay', async () => {
    const { root } = await open({ permissions: HR_PERMISSIONS });

    expect(text(root, '#workers-heading')).toBe('3 workers');
    const rows = rowsOf(root);
    expect(rows.map((row) => text(row, '.person__name'))).toEqual([
      'Ana Bautista',
      'Juan Dela Cruz',
      'Lito Navarro',
    ]);
    expect(text(rows[0]!, '.person__sub')).toBe('Helper, W-005');
    expect(rows[0]!.querySelector('a')!.getAttribute('href')).toBe('/workers/w5');
    // A worker with no posting says so in words.
    expect(rows.map((row) => text(row, '.place'))).toEqual([
      'Riverside Residences',
      'Riverside Residences',
      'Not posted to a project',
    ]);
    // Nearly everyone is active, so only another state is said.
    expect(rows.map((row) => text(row, 'app-status-chip'))).toEqual(['', '', 'On leave']);
    // Pay never appears in the list, whoever is looking.
    expect(root.textContent).not.toMatch(/₱|per day|per hour|rate/i);
  });

  it('gives a person who can only look no tick boxes and no way to hire', async () => {
    const { root } = await open({ permissions: VIEWER_PERMISSIONS });

    expect(rowsOf(root)).toHaveLength(3);
    expect(root.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(texts(root, 'button')).not.toContain('Post several to a project');
    expect(texts(root, 'a')).not.toContain('Hire a worker');
  });

  it('offers hiring to a person who manages workers, and posting several once asked for', async () => {
    const { root, harness } = await open({ permissions: HR_PERMISSIONS });

    expect(buttonNamed(root, 'Hire a worker').getAttribute('href')).toBe('/workers/new');
    expect(root.querySelector('input.tick')).toBeNull();

    await startPicking(root, harness);
    expect(text(root, '#workers-heading')).toBe('Tick the workers to post');
    // Nothing is offered until someone is ticked, and a row to tick is not a link that leaves the page.
    expect(root.querySelector('.action-bar')).toBeNull();
    expect(root.querySelector('.person--link')).toBeNull();

    tick(root, 'Ana Bautista');
    await settle(harness.fixture);
    expect(text(root, '.action-bar__text')).toBe('1 worker selected');
  });

  it('ticks everyone on the page at once, and forgets the ticks when the person cancels', async () => {
    const { root, harness } = await open({ permissions: HR_PERMISSIONS });
    await startPicking(root, harness);

    tick(root, 'Everyone on this page');
    await settle(harness.fixture);
    expect(text(root, '.action-bar__text')).toBe('3 workers selected');
    expect(root.querySelectorAll('.person--picked')).toHaveLength(3);

    buttonNamed(root, 'Cancel').click();
    await settle(harness.fixture);
    expect(root.querySelector('.action-bar')).toBeNull();
    expect(root.querySelectorAll('.person--link')).toHaveLength(3);
    await startPicking(root, harness);
    expect(root.querySelectorAll('.person--picked')).toHaveLength(0);
  });

  it('asks the server for the chosen status, project and page, and keeps them in the address', async () => {
    const { list, harness, router } = await open({
      url: '/workers?status=OnLeave&project=p1&search=ana&page=2',
    });

    expect(list).toHaveBeenCalledWith({
      search: 'ana',
      status: 'OnLeave',
      projectId: 'p1',
      page: 2,
      pageSize: 25,
    });

    // Choosing another status chip starts again at page 1 and shows in the address.
    buttonNamed(harness.fixture.nativeElement as HTMLElement, 'Suspended').click();
    await settle(harness.fixture);
    expect(router.url).toBe('/workers?status=Suspended&project=p1&search=ana');
  });

  it('folds the rarely used statuses under Former workers, one tap away', async () => {
    const { root, harness, router } = await open({ permissions: HR_PERMISSIONS });

    expect(texts(root, '.filter-chip')).toEqual(['All', 'Active', 'On leave', 'Suspended', 'Former workers']);

    buttonNamed(root, 'Former workers').click();
    await settle(harness.fixture);
    expect(texts(root, '.filter-chip')).toEqual(['All', 'Active', 'On leave', 'Suspended', 'Resigned', 'Retired', 'Terminated']);
    buttonNamed(root, 'Retired').click();
    await settle(harness.fixture);
    expect(router.url).toContain('status=Retired');
  });

  it('shows nothing to search yet, and the one next step, when there are no workers at all', async () => {
    const { root } = await open({ items: [], permissions: HR_PERMISSIONS });

    expect(root.querySelector('app-search-box')).toBeNull();
    expect(root.querySelector('.filter-chips')).toBeNull();
    expect(text(root, 'app-empty-state')).toContain('No workers yet');
    expect(buttonNamed(root, 'Hire a worker').getAttribute('href')).toBe('/workers/new');
    // The next step is offered once, not twice.
    expect(texts(root, 'a').filter((label) => label === 'Hire a worker')).toHaveLength(1);
  });

  it('offers to clear the filters when none match', async () => {
    const { root } = await open({ items: [], url: '/workers?status=Retired' });

    expect(text(root, 'app-empty-state')).toContain('No workers match');
    expect(buttonNamed(root, 'Show all workers')).toBeTruthy();
  });
});

describe('WorkersPage crew posting', () => {
  it('names how many are selected and opens the dialog for the crew', async () => {
    const { root, harness } = await open({ permissions: HR_PERMISSIONS });
    await startPicking(root, harness);

    tick(root, 'Ana Bautista');
    tick(root, 'Juan Dela Cruz');
    await settle(harness.fixture);
    expect(text(root, '.action-bar__text')).toBe('2 workers selected');
    await postTicked(root, harness);

    expect(text(root, 'app-assign-dialog .dialog__title')).toBe('Assign 2 workers to a project');
  });

  it('keeps the dialog open and lists every worker the server refused, with the reason', async () => {
    const assignMany = stub(() =>
      throwError(() =>
        validationError({
          workers: [
            'Lito Navarro: Only an active worker can be assigned to a project.',
            'Juan Dela Cruz is already assigned there.',
          ],
        }),
      ),
    );
    const { root, harness } = await open({ permissions: HR_PERMISSIONS, assignMany });
    await startPicking(root, harness);
    tick(root, 'Ana Bautista');
    tick(root, 'Juan Dela Cruz');
    tick(root, 'Lito Navarro');
    await postTicked(root, harness);

    const select = root.querySelector<HTMLSelectElement>('app-assign-dialog select')!;
    select.value = 'p1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    buttonNamed(root, 'Assign workers').click();
    await settle(harness.fixture);

    // Everything that was sent is the whole crew, to the chosen project, from the date shown.
    expect(assignMany).toHaveBeenCalledTimes(1);
    const request = assignMany.mock.calls[0]![0] as {
      workerIds: string[];
      projectId: string;
      subProjectId: unknown;
    };
    expect(request.workerIds.sort()).toEqual(['w1', 'w5', 'w9']);
    expect(request.projectId).toBe('p1');
    expect(request.subProjectId).toBeNull();

    // The dialog stays open and says plainly what happened and why, one line for each refused worker.
    expect(root.querySelector('app-assign-dialog dialog[open]')).not.toBeNull();
    expect(text(root, 'app-assign-dialog .alert__title')).toBe("2 workers can't be assigned");
    expect(texts(root, 'app-assign-dialog .refusals li')).toEqual([
      'Lito Navarro: Only an active worker can be assigned to a project.',
      'Juan Dela Cruz is already assigned there.',
    ]);
    expect(text(root, 'app-assign-dialog .alert__text')).toContain('Nothing was changed.');
    // The selection is kept so the person can take the refused workers out and try again.
    expect(text(root, '.action-bar__text')).toBe('3 workers selected');
    // The refusal list is not repeated in a second, general error.
    expect(root.querySelectorAll('app-assign-dialog app-api-error-alert .alert')).toHaveLength(0);
  });

  it('posts the crew, clears the selection and reloads the list when the server accepts', async () => {
    const assignMany = stub(() => of([]));
    const { root, harness, list } = await open({ permissions: HR_PERMISSIONS, assignMany });
    await startPicking(root, harness);
    tick(root, 'Ana Bautista');
    await postTicked(root, harness);
    const calls = list.mock.calls.length;

    const select = root.querySelector<HTMLSelectElement>('app-assign-dialog select')!;
    select.value = 'p2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    buttonNamed(root, 'Assign worker').click();
    await settle(harness.fixture);

    expect(assignMany).toHaveBeenCalledTimes(1);
    expect(root.querySelector('app-assign-dialog')).toBeNull();
    // The page is a list of workers again, read afresh.
    expect(root.querySelector('.action-bar')).toBeNull();
    expect(root.querySelector('input.tick')).toBeNull();
    expect(list.mock.calls.length).toBeGreaterThan(calls);
  });

  it('asks for a project before sending anything', async () => {
    const assignMany = stub(() => of([]));
    const { root, harness } = await open({ permissions: HR_PERMISSIONS, assignMany });
    await startPicking(root, harness);
    tick(root, 'Ana Bautista');
    await postTicked(root, harness);

    buttonNamed(root, 'Assign worker').click();
    await settle(harness.fixture);

    expect(assignMany).not.toHaveBeenCalled();
    expect(text(root, 'app-assign-dialog .field__error')).toBe('Choose the project.');
  });
});

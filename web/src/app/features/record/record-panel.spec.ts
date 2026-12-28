import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { ProjectsApi } from '../projects/projects-api';
import { ProjectChoice, ProjectStatus } from '../projects/projects.models';
import { RecordPanel } from './record-panel';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

const project = (id: string, name: string, status: ProjectStatus = 'Active') =>
  ({ id, name, status, subProjects: [] }) as unknown as ProjectChoice;
const riverside = project('p1', 'Riverside Residences');
const harbor = project('p2', 'Harbor Warehouse', 'Planning');
const annex = project('p3', 'Annex', 'Completed');

interface Options {
  readonly at?: string;
  readonly permissions?: readonly string[];
  readonly projects?: readonly ProjectChoice[];
  readonly lookup?: () => Observable<readonly ProjectChoice[]>;
}

async function open(options: Options = {}) {
  const lookup = vi.fn(
    options.lookup ?? (() => of(options.projects ?? [riverside, harbor, annex])),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ProjectsApi, useValue: { lookup } },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.permissions ? { roles: ['Custom'], permissions: options.permissions } : {},
  );
  const router = TestBed.inject(Router);
  await router.navigateByUrl(options.at ?? '/today');
  const fixture = TestBed.createComponent(RecordPanel);
  const closed = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, router, lookup, closed };
}

async function pick(view: Awaited<ReturnType<typeof open>>, title: string) {
  const button = Array.from(view.root.querySelectorAll<HTMLButtonElement>('button.pick')).find(
    (item) => text(item, '.pick__title') === title,
  );
  if (!button) throw new Error(`Nothing to pick named "${title}"`);
  button.click();
  await settle(view.fixture);
}

describe('RecordPanel', () => {
  it('asks what to record, and offers only what the person records', async () => {
    const everything = await open();
    expect(text(everything.root, 'h2')).toBe('What do you want to record?');
    expect(texts(everything.root, '.pick__title')).toEqual([
      'Today’s crew',
      'A delivery',
      'A site report',
      'Progress',
      'A cost or supplier bill',
      'A client payment',
      'Stock moved',
      'A shop job',
      'A task for someone',
    ]);
    TestBed.resetTestingModule();

    const warehouse = await open({
      permissions: [Permission.receivingRecord, Permission.inventoryManage, Permission.tasksUse],
    });
    expect(texts(warehouse.root, '.pick__title')).toEqual([
      'A delivery',
      'Stock moved',
      'A task for someone',
    ]);
  });

  it('goes straight to the project that is open, without asking which one', async () => {
    const view = await open({ at: '/projects/p2/documents' });

    await pick(view, 'A cost or supplier bill');

    expect(view.router.url).toBe('/projects/p2/costs?new=1');
    expect(view.closed).toHaveBeenCalledTimes(1);
    expect(view.lookup).not.toHaveBeenCalled();
  });

  it('asks which project when several are open, and leaves finished ones out', async () => {
    const view = await open();

    await pick(view, 'A site report');
    expect(text(view.root, 'h2')).toBe('Which project?');
    expect(text(view.root, '.dialog__subtitle')).toBe('A site report');
    expect(texts(view.root, '.pick__title')).toEqual(['Riverside Residences', 'Harbor Warehouse']);
    expect(text(document.activeElement!, '.pick__title')).toBe('Riverside Residences');
    expect(view.closed).not.toHaveBeenCalled();

    await pick(view, 'Harbor Warehouse');
    expect(view.router.url).toBe('/projects/p2/diary?new=1');
    expect(view.closed).toHaveBeenCalledTimes(1);
  });

  it('does not ask when there is only one to choose', async () => {
    const view = await open({ projects: [riverside, annex] });

    await pick(view, 'Progress');

    expect(view.router.url).toBe('/projects/p1/progress');
  });

  it('goes back to the first question', async () => {
    const view = await open();
    await pick(view, 'Progress');

    buttonNamed(view.root, 'Record something else').click();
    await settle(view.fixture);

    expect(text(view.root, 'h2')).toBe('What do you want to record?');
    expect(texts(view.root, '.pick__title')).toContain('Progress');
  });

  it('says no project is open, and offers a new one only to someone who can add it', async () => {
    const manager = await open({ projects: [annex] });
    await pick(manager, 'Progress');
    expect(text(manager.root, 'app-empty-state')).toContain('No project is open');
    expect(buttonNamed(manager.root, 'New project').getAttribute('href')).toBe('/projects/new');
    TestBed.resetTestingModule();

    const engineer = await open({ projects: [], permissions: [Permission.progressWrite] });
    await pick(engineer, 'Progress');
    expect(text(engineer.root, 'app-empty-state')).toContain('No project is open');
    expect(engineer.root.querySelector('app-empty-state a')).toBeNull();
  });

  it('says when the projects could not be read, and tries again', async () => {
    let fail = true;
    const view = await open({
      lookup: () =>
        fail
          ? throwError(
              () =>
                new ApiError({
                  status: 500,
                  title: 'Something went wrong',
                  detail: 'Try again in a moment.',
                }),
            )
          : of([riverside, harbor]),
    });
    await pick(view, 'Progress');
    expect(text(view.root, 'app-api-error-alert')).toContain('Try again in a moment.');

    fail = false;
    buttonNamed(view.root, 'Try again').click();
    await settle(view.fixture);

    expect(texts(view.root, '.pick__title')).toEqual(['Riverside Residences', 'Harbor Warehouse']);
  });

  it('works from purchase orders for someone who receives there', async () => {
    const view = await open({
      permissions: [Permission.purchasingRead, Permission.purchasingReceive],
    });

    await pick(view, 'A delivery');

    expect(view.router.url).toBe('/purchasing?status=Approved');
  });
});

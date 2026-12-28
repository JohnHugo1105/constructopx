import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { buttonNamed, settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { Discussion } from '../collaboration/discussion';
import { OutlookApi } from '../outlook/outlook-api';
import { ProjectOutlook } from '../outlook/outlook.models';
import { outlookFixture, withoutProgress } from '../outlook/testing/outlook-fixtures';
import { ProjectContext } from './project-context';
import { ProjectOverviewTab } from './project-overview-tab';
import { Project } from './projects.models';

/** The discussion has its own tests; here it would only ask for its own data. */
@Component({
  selector: 'app-discussion',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class NoDiscussion {
  readonly kind = input<string>();
  readonly targetId = input<string>();
}

const project: Project = {
  id: 'p1',
  name: 'Harbour Tower',
  client: 'Acme Realty',
  location: 'Cebu',
  contractPriceMinor: 125000000,
  startDate: '2026-12-03',
  targetEndDate: null,
  status: 'Active',
  archiveReason: null,
  archiveNote: null,
  archivedAtUtc: null,
  subProjects: [],
  version: 1,
};

interface Options {
  readonly person?: Parameters<typeof signInForTest>[2];
  readonly outlook?: ProjectOutlook;
  readonly load?: () => Observable<ProjectOutlook>;
  readonly project?: Project;
  readonly phone?: boolean;
}

async function open(options: Options = {}) {
  const load = vi.fn(options.load ?? (() => of(options.outlook ?? outlookFixture())));
  const shown = signal(options.project ?? project);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: OutlookApi, useValue: { project: load } },
      {
        provide: Viewport,
        useValue: { isTablet: signal(!options.phone), isDesktop: signal(!options.phone) },
      },
      {
        provide: ProjectContext,
        useValue: {
          project: shown,
          projectId: signal('p1'),
          name: signal(project.name),
          subProjects: signal([]),
          canManage: signal(true),
          isArchived: signal(false),
          canEdit: signal(true),
          actionError: signal(null),
        },
      },
    ],
  });
  TestBed.overrideComponent(ProjectOverviewTab, {
    remove: { imports: [Discussion] },
    add: { imports: [NoDiscussion] },
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.person ?? {},
  );
  const fixture = TestBed.createComponent(ProjectOverviewTab);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, load, shown };
}

const WAREHOUSE = {
  roles: ['WarehouseKeeper'],
  permissions: ['projects.read', 'inventory.read'],
};

describe('ProjectOverviewTab: where the project will finish', () => {
  it('leads with where it will finish, why, and the one thing to do about it', async () => {
    const { root, load } = await open();

    expect(load).toHaveBeenCalledWith('p1');
    expect(text(root, 'app-outlook-lead h2')).toBe('On course to finish ₱10.84M over budget');
    expect(text(root, 'app-outlook-lead .why')).toContain('Concrete costs are ahead of the work.');
    // The page is the project's own, so there is no "Open project" beside the step.
    expect(texts(root, 'app-outlook-lead .actions a')).toEqual(['See the costs']);
    expect(root.querySelector('app-outlook-lead .actions a')!.getAttribute('href')).toBe(
      '/projects/p-river/costs',
    );
  });

  it('holds spending against the work done only once progress is recorded', async () => {
    const recorded = await open();
    expect(texts(recorded.root, '.gap__name b')).toEqual(['Concrete', 'Mechanical']);
    TestBed.resetTestingModule();

    const nothing = await open({ outlook: withoutProgress() });
    expect(nothing.root.querySelector('app-division-gaps')).toBeNull();
    expect(text(nothing.root, 'app-outlook-lead h2')).toBe('₱9.74M spent of a ₱18.44M budget');
  });

  it('looks back once the project is finished: what it cost, and no division to act on', async () => {
    const { root } = await open({ outlook: outlookFixture({ projectStatus: 'Completed' }) });

    expect(text(root, 'app-outlook-lead h2')).toBe('Finished ₱8.71M under budget');
    expect(root.querySelector('app-division-gaps')).toBeNull();
  });

  it('asks again when the project changes, so finishing it changes what the page says', async () => {
    const { fixture, load, shown } = await open();

    shown.set({ ...project, status: 'Completed', version: 2 });
    await settle(fixture);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps the rest of the page when the figures cannot load, and Try again asks again', async () => {
    let fail = true;
    const { fixture, root } = await open({
      load: () =>
        fail
          ? throwError(
              () =>
                new ApiError({
                  status: 500,
                  title: 'Something went wrong',
                  detail: "We couldn't finish that. Try again in a moment.",
                }),
            )
          : of(outlookFixture()),
    });
    expect(text(root, 'app-api-error-alert')).toContain("We couldn't finish that.");
    expect(text(root, '#details-heading')).toBe('Project details');

    fail = false;
    buttonNamed(root, 'Try again').click();
    await settle(fixture);

    expect(text(root, 'app-outlook-lead h2')).toContain('On course to finish');
  });

  it('shows no figure, and asks for none, for someone who cannot see costs', async () => {
    const { root, load } = await open({ person: WAREHOUSE });

    expect(load).not.toHaveBeenCalled();
    expect(root.querySelector('app-lead-panel')).toBeNull();
    expect(root.querySelector('app-division-gaps')).toBeNull();
    expect(root.textContent).not.toContain('₱');
  });
});

describe('ProjectOverviewTab: the details', () => {
  const details = '[aria-labelledby="details-heading"]';

  it('shows the contract price to someone who can see costs', async () => {
    const { root } = await open();

    expect(texts(root, `${details} dt`)).toContain('Contract price');
    expect(text(root, details)).toContain('₱1,250,000.00');
  });

  it('reads a price of zero as not set', async () => {
    const { root } = await open({ project: { ...project, contractPriceMinor: 0 } });

    expect(text(root, details)).toContain('Contract priceNot set');
    expect(text(root, details)).not.toContain('₱0.00');
  });

  it('leaves the contract price row out, rather than saying "Not set", for someone who cannot see costs', async () => {
    const { root } = await open({ person: WAREHOUSE });

    expect(texts(root, `${details} dt`)).toEqual([
      'Client',
      'Location',
      'Start date',
      'Target end date',
    ]);
    expect(root.textContent).not.toContain('1,250,000');
  });

  it('offers editing beside the details on a wide screen', async () => {
    const { root } = await open();

    expect(buttonNamed(root, 'Edit project').getAttribute('href')).toBe('/projects/p1/edit');
    expect(root.querySelector('app-project-actions')).toBeNull();
  });

  it('keeps what can be done with a running project behind one menu there on a phone', async () => {
    const { fixture, root } = await open({ phone: true });

    root.querySelector<HTMLButtonElement>('app-project-actions button')!.click();
    await settle(fixture);

    expect(texts(root, '.menu__panel .menu__item')).toEqual([
      'Edit project',
      'Mark completed',
      'Put on hold',
      'Archive project',
    ]);
  });
});

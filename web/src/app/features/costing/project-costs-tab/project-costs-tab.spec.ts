import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../../core/api/api-error';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { Viewport } from '../../../shared/ui/viewport/viewport';
import { buttonNamed, settle, text, texts, type } from '../../../testing/dom';
import { VIEWER_PERMISSIONS, signInForTest } from '../../../testing/session-fixture';
import { ProjectContext } from '../../projects/project-context';
import { ProjectsApi } from '../../projects/projects-api';
import { Project } from '../../projects/projects.models';
import { CostingApi } from '../costing-api';
import { CostEntry, TotaledPage } from '../costing.models';
import {
  PROJECT_ID,
  costEntryFixture,
  pageWithTotals,
  projectFixture,
  referenceFixture,
} from '../testing/costing-fixtures';
import { ProjectCostsTab } from './project-costs-tab';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const manual = costEntryFixture();
const payroll = costEntryFixture({
  id: 'ce-2',
  description: 'Labor, week 42',
  origin: 'Payroll',
  sourceDealer: 'Payroll',
  invoiceNumber: null,
  canEdit: false,
  grossMinor: 4500000,
  netMinor: 4017857,
  vatMinor: 482143,
});
const stock = costEntryFixture({
  id: 'ce-3',
  description: 'Steel transfer',
  origin: 'Inventory',
  sourceDealer: 'Warehouse',
  invoiceNumber: null,
  canEdit: false,
});
const voided = costEntryFixture({
  id: 'ce-4',
  description: 'Wrong invoice',
  status: 'Voided',
  voidReason: 'Entered twice',
  canEdit: false,
});

interface Options {
  readonly url?: string;
  readonly project?: Project;
  readonly permissions?: readonly string[];
  readonly entries?: TotaledPage<CostEntry>;
  readonly tablet?: boolean;
  readonly api?: Record<string, Mock<Call>>;
}

async function open(options: Options = {}) {
  const api = {
    reference: stub(() => of(referenceFixture())),
    listCostEntries: stub(() => of(options.entries ?? pageWithTotals([manual, payroll, stock]))),
    ...options.api,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'projects/:id/costs', component: ProjectCostsTab }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      ProjectContext,
      { provide: ProjectsApi, useValue: {} },
      { provide: CostingApi, useValue: api },
      {
        provide: Viewport,
        useValue: { isTablet: signal(options.tablet ?? true), isDesktop: signal(true) },
      },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.permissions ? { roles: ['Custom'], permissions: options.permissions } : {},
  );
  TestBed.inject(ProjectContext).replace(options.project ?? projectFixture());
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? `/projects/${PROJECT_ID}/costs`, ProjectCostsTab);
  await settle(harness.fixture);
  return {
    harness,
    root: harness.fixture.nativeElement as HTMLElement,
    api,
    router: TestBed.inject(Router),
  };
}

const WRITER = [Permission.projectsRead, Permission.costsRead, Permission.costsWrite];
const costRows = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('app-cost-entries-list button.list-row'));
const rowFor = (root: HTMLElement, description: string) =>
  costRows(root).find((row) => row.textContent?.includes(description))!;
/** Opens a cost, and returns the panel that shows everything on record about it. */
async function openCost(harness: RouterTestingHarness, root: HTMLElement, description: string) {
  rowFor(root, description).click();
  await settle(harness.fixture);
  return root.querySelector<HTMLElement>('app-line-panel')!;
}

describe('ProjectCostsTab: the list', () => {
  it('shows each cost as when, from whom and how much, and opens everything on record about it', async () => {
    const { harness, root } = await open();

    const first = rowFor(root, 'Pipe rental and fittings');
    expect(text(first, '.list-row__sub')).toBe(
      '23 Oct 2026, Cebu Plumbing Supply, invoice CPS-7781, 15200 Process Piping',
    );
    expect(text(first, '.entry__total')).toBe('₱215,000.00');

    const panel = await openCost(harness, root, 'Pipe rental and fittings');
    expect(texts(panel, '.sum-list > div').slice(0, 6)).toEqual([
      'Quantity1 lot',
      'Unit cost₱215,000.00, includes VAT',
      'Before VAT₱191,964.29',
      'VAT₱23,035.71',
      'Total₱215,000.00',
      'Date23 Oct 2026',
    ]);
  });

  it('says where a cost came from only when the system made it, in words and with an icon', async () => {
    const { root } = await open();

    expect(rowFor(root, 'Pipe rental and fittings').querySelector('app-status-chip')).toBeNull();
    expect(texts(root, 'app-cost-entries-list app-status-chip')).toEqual(['Payroll', 'Inventory']);
    expect(root.querySelectorAll('app-cost-entries-list app-status-chip app-icon')).toHaveLength(2);
  });

  it('says how many costs there are and their total, for the whole filtered set', async () => {
    const { root } = await open({
      entries: pageWithTotals(
        [manual],
        { netMinor: 643750002, vatMinor: 77249998, grossMinor: 721000000 },
        7,
      ),
    });

    expect(text(root, '#costs-heading + p')).toBe('7 costs, ₱7,210,000.00 with VAT');
    expect(text(root, '.panel__foot p')).toBe('₱6,437,500.02 before VAT and ₱772,499.98 VAT.');
  });

  it('shows a voided cost with its reason, struck out and with nothing to press, when asked for', async () => {
    const { harness, root } = await open({
      url: `/projects/${PROJECT_ID}/costs?voided=1`,
      permissions: WRITER,
      entries: pageWithTotals([voided], undefined, 1, 1),
    });

    const row = rowFor(root, 'Wrong invoice');
    expect(text(row, 'app-status-chip')).toBe('Voided');
    expect(row.classList).toContain('entry--voided');
    expect(text(root, '.panel__foot')).toContain('Voided ones are not counted.');
    const panel = await openCost(harness, root, 'Wrong invoice');
    expect(text(panel, '.note')).toBe('Voided: Entered twice');
    expect(panel.querySelector('.dialog-actions')).toBeNull();
  });

  it('asks the API for the filters in the address, including dates and source', async () => {
    const { root, api } = await open({
      url: `/projects/${PROJECT_ID}/costs?origin=Payroll&from=2026-10-01&to=2026-10-31&search=CPS&voided=1&division=15`,
    });

    expect(api['listCostEntries']).toHaveBeenCalledWith(
      PROJECT_ID,
      {
        subProjectId: '',
        division: 15,
        itemType: '',
        origin: 'Payroll',
        from: '2026-10-01',
        to: '2026-10-31',
        search: 'CPS',
        includeVoided: true,
      },
      { page: 1, pageSize: 25 },
    );
    // Division, source and the two dates. Listing the voided costs too hides nothing, so it is not a filter.
    expect(text(root, 'app-filter-toggle')).toBe('Filters (4)');
  });

  it('offers the voided costs under a list of any length', async () => {
    const { harness, root, api, router } = await open({
      entries: pageWithTotals([manual], undefined, 1, 1),
    });
    expect(root.querySelector('app-filter-toggle')).toBeNull();
    buttonNamed(root, 'Show 1 voided cost').click();
    await settle(harness.fixture);

    expect(new URL(router.url, 'http://app.test').searchParams.get('voided')).toBe('1');
    expect(api['listCostEntries']!.mock.calls.at(-1)![1]).toMatchObject({ includeVoided: true });
    expect(texts(root, 'button')).toContain('Hide voided cost');
  });

  it('has no such link while nothing is voided', async () => {
    const { root } = await open();
    expect(texts(root, 'button').filter((label) => label.includes('voided'))).toEqual([]);
  });

  it('says when every cost was voided, with the way to them, and offers them where a search finds nothing else', async () => {
    const zero = { netMinor: 0, vatMinor: 0, grossMinor: 0 };
    const all = await open({ entries: pageWithTotals<CostEntry>([], zero, 0, 2) });
    expect(text(all.root, 'app-empty-state')).toContain('Every cost was voided');
    expect(texts(all.root, 'button')).toContain('Show 2 voided costs');
    TestBed.resetTestingModule();

    const searched = await open({
      url: `/projects/${PROJECT_ID}/costs?search=CPS`,
      entries: pageWithTotals<CostEntry>([], zero, 0, 1),
    });
    expect(text(searched.root, 'app-empty-state')).toContain('No costs match');
    expect(texts(searched.root, 'button')).toContain('Show 1 voided cost');
  });

  it('shows the one next step when nothing has been spent yet', async () => {
    const empty = pageWithTotals([], { netMinor: 0, vatMinor: 0, grossMinor: 0 });
    const writer = await open({ permissions: WRITER, entries: empty });
    expect(text(writer.root, 'app-empty-state')).toContain(
      'Record the first invoice or receipt to see what this project has spent.',
    );
    expect(texts(writer.root, 'button')).toContain('Record a cost');
    TestBed.resetTestingModule();

    const reader = await open({ permissions: VIEWER_PERMISSIONS, entries: empty });
    expect(text(reader.root, 'app-empty-state')).toContain(
      'A cost engineer can record the first cost.',
    );
    expect(texts(reader.root, 'button')).not.toContain('Record a cost');
  });
});

describe('ProjectCostsTab: entries made by the system', () => {
  it('has no Edit or Void on a cost made by payroll or stock, and says where to correct it', async () => {
    const { harness, root } = await open({ permissions: WRITER });
    const close = async () => {
      root.querySelector<HTMLButtonElement>('app-line-panel button[aria-label="Close"]')!.click();
      await settle(harness.fixture);
      expect(root.querySelector('app-line-panel')).toBeNull();
    };

    const labor = await openCost(harness, root, 'Labor, week 42');
    expect(text(labor, '.note')).toBe('Made by payroll: correct it in Payroll.');
    expect(labor.querySelector('.dialog-actions')).toBeNull();
    await close();

    const steel = await openCost(harness, root, 'Steel transfer');
    expect(text(steel, '.note')).toBe('Made by inventory: correct it in Stock.');
    expect(steel.querySelector('.dialog-actions')).toBeNull();
    await close();

    // One somebody recorded has both.
    const pipe = await openCost(harness, root, 'Pipe rental and fittings');
    expect(texts(pipe, '.dialog-actions button')).toEqual(['Edit cost', 'Void cost']);
    expect(pipe.querySelector('.note')).toBeNull();
  });
});

describe('ProjectCostsTab: who can change what', () => {
  it('gives people who may write the record button', async () => {
    const { root } = await open({ permissions: WRITER });

    expect(texts(root, '.panel__head button')).toEqual(['Record a cost']);
    expect(root.querySelector('.rows__note')).toBeNull();
  });

  it('shows people who may only read every cost and the total but no buttons, and says who records them', async () => {
    const { harness, root } = await open({ permissions: VIEWER_PERMISSIONS });

    expect(costRows(root)).toHaveLength(3);
    expect(text(root, '#costs-heading + p')).toContain('3 costs');
    expect(texts(root, 'button')).not.toContain('Record a cost');
    expect(text(root, '.rows__note')).toBe('A cost engineer or an accountant can record costs.');
    expect(root.querySelector('button[disabled], button[aria-disabled="true"]')).toBeNull();
    expect(root.textContent).not.toContain('Archived');
    const panel = await openCost(harness, root, 'Pipe rental and fittings');
    expect(panel.querySelector('.dialog-actions')).toBeNull();
  });

  it('turns every write off for an archived project and says why to the people who could have written', async () => {
    const { harness, root } = await open({
      permissions: WRITER,
      project: projectFixture({ status: 'Archived' }),
    });

    expect(texts(root, 'button')).not.toContain('Record a cost');
    expect(text(root, '.rows__note')).toBe("Archived: costs can't be recorded, changed or voided.");
    expect(costRows(root)).toHaveLength(3);
    const panel = await openCost(harness, root, 'Pipe rental and fittings');
    expect(panel.querySelector('.dialog-actions')).toBeNull();
  });
});

describe('ProjectCostsTab: download', () => {
  it('links the costs as a plain download carrying the current filters', async () => {
    const { root } = await open({
      url: `/projects/${PROJECT_ID}/costs?origin=Manual&from=2026-10-01&search=CPS`,
    });

    const link = buttonNamed(root, 'Download these costs (CSV)') as HTMLAnchorElement;
    expect(link.tagName).toBe('A');
    expect(link.hasAttribute('download')).toBe(true);
    const url = new URL(link.getAttribute('href')!, 'http://app.test');
    expect(url.pathname).toBe(`/api/projects/${PROJECT_ID}/cost-entries/export`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      origin: 'Manual',
      from: '2026-10-01',
      search: 'CPS',
    });
  });
});

describe('ProjectCostsTab: recording, editing and voiding', () => {
  it('opens the form to record a cost with supplier and invoice fields', async () => {
    const { harness, root } = await open({ permissions: WRITER });

    buttonNamed(root, 'Record a cost').click();
    await settle(harness.fixture);

    expect(text(root, 'app-line-dialog .dialog__title')).toBe('Record a cost');
    expect(root.querySelector('[formControlName="sourceDealer"]')).not.toBeNull();
    expect(root.querySelector('[formControlName="invoiceNumber"]')).not.toBeNull();
  });

  it('opens the form filled in to edit a manual cost', async () => {
    const { harness, root } = await open({ permissions: WRITER });

    const panel = await openCost(harness, root, 'Pipe rental and fittings');
    buttonNamed(panel, 'Edit cost').click();
    await settle(harness.fixture);

    expect(text(root, 'app-line-dialog .dialog__title')).toBe('Edit cost');
    expect(root.querySelector<HTMLInputElement>('[formControlName="invoiceNumber"]')!.value).toBe(
      'CPS-7781',
    );
  });

  it("shows that day's entries from the supplier when the person asks to open the existing invoice, and closes the form", async () => {
    const duplicate = new ApiError({
      status: 422,
      title: 'Some details need your attention',
      detail: 'Check the highlighted fields and try again.',
      code: 'validation_failed',
      errors: {
        invoiceNumber: [
          'This supplier invoice is already recorded for this project, dated 23 Oct 2026. Check the invoice number.',
        ],
      },
    });
    const createCostEntry = stub(() => throwError(() => duplicate));
    const { harness, root, api, router } = await open({
      permissions: WRITER,
      url: `/projects/${PROJECT_ID}/costs?origin=Payroll`,
      api: { createCostEntry },
    });

    buttonNamed(root, 'Record a cost').click();
    await settle(harness.fixture);
    type(root, '[formControlName="sourceDealer"]', 'Cebu Plumbing Supply');
    type(root, '[formControlName="invoiceNumber"]', 'CPS-7781');
    type(root, '[formControlName="description"]', 'Pipe rental');
    Array.from(root.querySelectorAll<HTMLElement>('label.choice'))
      .find((item) => item.querySelector('.choice__label')?.textContent?.trim() === 'Equipment')!
      .querySelector('input')!
      .click();
    type(root, 'app-number-input input', '1');
    type(root, '[formControlName="unit"]', 'lot');
    type(root, 'app-money-input input', '215,000.00');
    Array.from(root.querySelectorAll<HTMLElement>('label.choice'))
      .find((item) => item.textContent?.includes('Unit cost includes VAT'))!
      .querySelector('input')!
      .click();
    root.querySelector<HTMLButtonElement>('app-line-dialog button[type="submit"]')!.click();
    await settle(harness.fixture);
    expect(text(root, 'app-line-dialog .field__error')).toContain('already recorded');

    buttonNamed(root, 'Open the existing entry').click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    expect(root.querySelector('app-line-dialog')).toBeNull();
    const params = new URL(router.url, 'http://app.test').searchParams;
    // The server ignores case and punctuation in an invoice number, so a text search for it could miss the entry:
    // the list shows the day the server named, from that supplier.
    expect(params.get('search')).toBe('Cebu Plumbing Supply');
    expect(params.get('from')).toBe('2026-10-23');
    expect(params.get('to')).toBe('2026-10-23');
    // Every other filter is cleared so the entry is not hidden by one.
    expect(params.get('origin')).toBeNull();
    expect(api['listCostEntries'].mock.calls.at(-1)![1]).toMatchObject({
      search: 'Cebu Plumbing Supply',
      from: '2026-10-23',
      to: '2026-10-23',
      origin: '',
    });
  });

  it('falls back to searching the invoice number when the server names no date', async () => {
    const createCostEntry = stub(() =>
      throwError(
        () =>
          new ApiError({
            status: 422,
            title: 'Some details need your attention',
            detail: 'Check the highlighted fields and try again.',
            code: 'validation_failed',
            errors: {
              invoiceNumber: ['This supplier invoice is already recorded for this project.'],
            },
          }),
      ),
    );
    const { harness, root, router } = await open({ permissions: WRITER, api: { createCostEntry } });

    buttonNamed(root, 'Record a cost').click();
    await settle(harness.fixture);
    type(root, '[formControlName="sourceDealer"]', 'Cebu Plumbing Supply');
    type(root, '[formControlName="invoiceNumber"]', 'CPS-7781');
    type(root, '[formControlName="description"]', 'Pipe rental');
    Array.from(root.querySelectorAll<HTMLElement>('label.choice'))
      .find((item) => item.querySelector('.choice__label')?.textContent?.trim() === 'Equipment')!
      .querySelector('input')!
      .click();
    type(root, 'app-number-input input', '1');
    type(root, '[formControlName="unit"]', 'lot');
    type(root, 'app-money-input input', '215,000.00');
    Array.from(root.querySelectorAll<HTMLElement>('label.choice'))
      .find((item) => item.textContent?.includes('No VAT'))!
      .querySelector('input')!
      .click();
    root.querySelector<HTMLButtonElement>('app-line-dialog button[type="submit"]')!.click();
    await settle(harness.fixture);
    buttonNamed(root, 'Open the existing entry').click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    const params = new URL(router.url, 'http://app.test').searchParams;
    expect(params.get('search')).toBe('CPS-7781');
    expect(params.get('from')).toBeNull();
  });

  it('asks for a reason before voiding, then voids with the version it loaded and reloads', async () => {
    const voidCostEntry = stub(() => of(costEntryFixture({ status: 'Voided' })));
    const { harness, root, api } = await open({ permissions: WRITER, api: { voidCostEntry } });
    const before = api['listCostEntries']!.mock.calls.length;

    const panel = await openCost(harness, root, 'Pipe rental and fittings');
    buttonNamed(panel, 'Void cost').click();
    await settle(harness.fixture);
    expect(text(root, 'app-reason-dialog .dialog__title')).toBe('Void this cost?');
    expect(text(root, 'app-reason-dialog p')).toBe(
      "It stays on record, no longer counts in totals, and can't be restored.",
    );

    root.querySelector<HTMLButtonElement>('app-reason-dialog button[type="submit"]')!.click();
    await settle(harness.fixture);
    expect(voidCostEntry).not.toHaveBeenCalled();
    expect(text(root, 'app-reason-dialog .field__error')).toBe(
      'Say why this cost is being voided.',
    );

    type(root, 'app-reason-dialog textarea', 'Entered twice');
    buttonNamed(root, 'Void cost').click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    expect(voidCostEntry).toHaveBeenCalledWith('ce-1', 'Entered twice', 2);
    expect(root.querySelector('app-reason-dialog')).toBeNull();
    expect(api['listCostEntries']!.mock.calls.length).toBe(before + 1);
  });
});

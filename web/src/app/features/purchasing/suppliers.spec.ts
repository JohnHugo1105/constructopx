import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import type { Mock } from 'vitest';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { buttonNamed, settle, text, texts, type } from '../../testing/dom';
import { pageOf, signInForTest } from '../../testing/session-fixture';
import { PurchasingApi } from './purchasing-api';
import { FIRM_ID, supplierFixture } from './purchasing.fixtures';
import { SupplierFormPage } from './supplier-form-page';
import { SuppliersPage } from './suppliers-page';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const READER = [Permission.suppliersRead, Permission.purchasingRead, Permission.projectsRead];

async function open(_component: unknown, url: string, api: Record<string, Mock<Call>> = {}, permissions?: readonly string[]) {
  const firm = { id: 'f1', name: 'Visayas Steel Trading', isSupplier: true, isSubcontractor: false, contactPerson: 'Mara Co', phone: '0917 555 0104', email: null, isArchived: false, version: 0 };
  const purchasing = {
    listSuppliers: stub(() => of(pageOf([firm, { ...firm, id: 'f2', name: 'Dela Cruz Masonry', isSupplier: false, isSubcontractor: true, isArchived: true }]))),
    getSupplier: stub(() => of(supplierFixture())),
    createSupplier: stub(() => of(supplierFixture())),
    updateSupplier: stub(() => of(supplierFixture({ version: 1 }))),
    archiveSupplier: stub(() => of(supplierFixture({ isArchived: true, version: 1 }))),
    restoreSupplier: stub(() => of(supplierFixture({ version: 2 }))),
    ...api,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'purchasing/suppliers', component: SuppliersPage },
          { path: 'purchasing/suppliers/new', component: SupplierFormPage },
          { path: 'purchasing/suppliers/:id', component: SupplierFormPage },
          { path: 'purchasing', component: Blank },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PurchasingApi, useValue: purchasing },
      { provide: Viewport, useValue: { isTablet: signal(true), isDesktop: signal(true) } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), permissions ? { permissions } : {});
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await settle(harness.fixture);
  return { harness, root: harness.fixture.nativeElement as HTMLElement, purchasing };
}

describe('SuppliersPage', () => {
  it('lists the firms with their kind and contact, archived ones marked', async () => {
    const { root } = await open(SuppliersPage, '/purchasing/suppliers');

    expect(text(root, '#suppliers-heading')).toBe('2 suppliers');
    expect(texts(root, '.list-row__title')).toEqual(['Visayas Steel Trading', 'Dela Cruz Masonry']);
    expect(texts(root, '.list-row__sub')).toEqual([
      'Supplier, Mara Co, 0917 555 0104',
      'Subcontractor, Mara Co, 0917 555 0104',
    ]);
    expect(texts(root, '.list-row').map((row) => row.includes('Archived'))).toEqual([false, true]);
    expect(root.querySelector('.list-row')!.getAttribute('href')).toBe('/purchasing/suppliers/f1');
  });

  it('asks for active firms only until archived ones are asked for', async () => {
    const { harness, root, purchasing } = await open(SuppliersPage, '/purchasing/suppliers');
    expect(purchasing.listSuppliers.mock.calls[0]![0]).toMatchObject({ includeArchived: false, kind: '' });

    buttonNamed(root, 'Include archived').click();
    await settle(harness.fixture);

    expect(purchasing.listSuppliers.mock.calls.at(-1)![0]).toMatchObject({ includeArchived: true });
  });

  it('gives people who manage firms the next step and nobody else', async () => {
    const manager = await open(SuppliersPage, '/purchasing/suppliers');
    expect(buttonNamed(manager.root, 'Add a supplier').getAttribute('href')).toBe('/purchasing/suppliers/new');
    TestBed.resetTestingModule();

    const reader = await open(SuppliersPage, '/purchasing/suppliers', {}, READER);
    expect(reader.root.textContent).not.toContain('Add a supplier');
  });
});

describe('SupplierFormPage', () => {
  it('asks for a name and a kind, and sends nothing until both are given', async () => {
    const { harness, root, purchasing } = await open(SupplierFormPage, '/purchasing/suppliers/new');
    root.querySelector<HTMLInputElement>('[formControlName="isSupplier"]')!.click();
    await settle(harness.fixture);

    buttonNamed(root, 'Add supplier').click();
    await settle(harness.fixture);

    expect(purchasing.createSupplier).not.toHaveBeenCalled();
    expect(root.textContent).toContain("Enter the supplier's name.");
    expect(root.textContent).toContain('Choose whether this supplier supplies goods, does subcontract work, or both.');
  });

  it('adds a firm with the kinds ticked', async () => {
    const { harness, root, purchasing } = await open(SupplierFormPage, '/purchasing/suppliers/new');

    type(root, '[formControlName="name"]', 'Cebu Formworks');
    root.querySelector<HTMLInputElement>('[formControlName="isSubcontractor"]')!.click();
    buttonNamed(root, 'Add supplier').click();
    await settle(harness.fixture);

    expect(purchasing.createSupplier).toHaveBeenCalledTimes(1);
    expect(purchasing.createSupplier.mock.calls[0]![0]).toMatchObject({ name: 'Cebu Formworks', isSupplier: true, isSubcontractor: true, email: null, tin: null });
    // The request id lets the server answer a repeated send with the firm it already made.
    expect(purchasing.createSupplier.mock.calls[0]![1]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('saves a change with the version it opened and archives with a confirmation', async () => {
    const { harness, root, purchasing } = await open(SupplierFormPage, '/purchasing/suppliers/f1');

    type(root, '[formControlName="phone"]', '0917 000 1111');
    buttonNamed(root, 'Save supplier').click();
    await settle(harness.fixture);
    expect(purchasing.updateSupplier.mock.calls[0]![2]).toBe(0);

    buttonNamed(root, 'Archive supplier').click();
    await settle(harness.fixture);
    expect(document.body.textContent).toContain('Archive this supplier?');
    Array.from(document.querySelectorAll<HTMLElement>('app-confirm-dialog button')).find((button) => button.textContent?.trim() === 'Archive supplier')!.click();
    await settle(harness.fixture);

    expect(purchasing.archiveSupplier).toHaveBeenCalledWith(FIRM_ID, 1);
    expect(root.textContent).toContain('This supplier is archived');
    expect(buttonNamed(root, 'Restore supplier')).toBeTruthy();
  });

  it('shows the details to someone who may not change firms, without buttons that change them', async () => {
    const { root } = await open(SupplierFormPage, '/purchasing/suppliers/f1', {}, READER);

    expect(root.querySelector<HTMLInputElement>('[formControlName="name"]')!.disabled).toBe(true);
    expect(root.textContent).not.toContain('Save supplier');
    expect(root.textContent).not.toContain('Archive supplier');
  });
});

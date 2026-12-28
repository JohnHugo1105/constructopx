import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { SessionState } from '../../core/session/session-state';
import { formatDate, todayIn } from '../../shared/presentation/business-time';
import { daysLate, expectedWords } from '../../shared/presentation/delivery';
import { formatMoney } from '../../shared/presentation/money';
import { BillingApi } from '../billing/billing-api';
import { InventoryApi } from '../inventory/inventory-api';
import { quantityWithUnit } from '../inventory/inventory-presentation';
import { ProjectsApi } from '../projects/projects-api';
import { PurchasingApi } from '../purchasing/purchasing-api';
import { ReceivingApi } from '../receiving/receiving-api';
import { placeOf } from '../receiving/receiving-presentation';
import { SubcontractsApi } from '../subcontracts/subcontracts-api';
import { WorkforceApi } from '../workforce/workforce-api';
import { SearchScope, SearchScopeKey } from './search-scopes';

export interface SearchHit {
  readonly title: string;
  /** One line that tells two alike hits apart: whose it is, where, how much. */
  readonly sub: string;
  readonly link: readonly unknown[];
}

export interface SearchGroup {
  readonly scope: SearchScope;
  readonly hits: readonly SearchHit[];
  readonly total: number;
  /** The list could not be read this time. */
  readonly failed: boolean;
}

/** How many of each kind the panel shows; the list itself shows the rest. */
const HITS_PER_GROUP = 4;

interface Found {
  readonly hits: readonly SearchHit[];
  readonly total: number;
}

const line = (...parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(', ');

/** Looks a text up in the app's own lists, one small page of each. */
@Injectable({ providedIn: 'root' })
export class SearchFinder {
  private readonly session = inject(SessionState);
  private readonly projects = inject(ProjectsApi);
  private readonly purchasing = inject(PurchasingApi);
  private readonly subcontracts = inject(SubcontractsApi);
  private readonly billing = inject(BillingApi);
  private readonly workforce = inject(WorkforceApi);
  private readonly receiving = inject(ReceivingApi);
  private readonly inventory = inject(InventoryApi);

  /** The first matches in one list. A list that cannot be read never hides what the others found. */
  find(scope: SearchScope, text: string): Observable<SearchGroup> {
    return this.lookUp[scope.key](text).pipe(
      map((found) => ({ scope, ...found, failed: false })),
      catchError(() => of({ scope, hits: [], total: 0, failed: true })),
    );
  }

  private readonly lookUp: Record<SearchScopeKey, (text: string) => Observable<Found>> = {
    projects: (text) =>
      this.projects.list(this.page(text)).pipe(
        map(({ items, total }) => ({
          total,
          hits: items.map((item) => ({
            title: item.name,
            sub: line(item.client, item.location),
            link: ['/projects', item.id],
          })),
        })),
      ),
    orders: (text) =>
      this.purchasing.listOrders(this.page(text)).pipe(
        map(({ items, total }) => ({
          total,
          hits: items.map((item) => ({
            title: line(item.number, item.supplierName),
            sub: line(item.projectName, this.money(item.grossMinor)),
            link: ['/purchasing/orders', item.id],
          })),
        })),
      ),
    subcontracts: (text) =>
      this.subcontracts.list(this.page(text)).pipe(
        map(({ items, total }) => ({
          total,
          hits: items.map((item) => ({
            title: line(item.number, item.subcontractorName),
            sub: line(item.title, item.projectName),
            link: ['/subcontracts', item.id],
          })),
        })),
      ),
    bills: (text) =>
      this.billing.listBills(this.page(text)).pipe(
        map(({ items, total }) => ({
          total,
          hits: items.map((item) => ({
            title: line(item.number ? `Bill ${item.number}` : 'Draft bill', item.projectName),
            sub: line(this.money(item.netReceivableMinor), `due ${formatDate(item.dueDate)}`),
            link: ['/billing/bills', item.id],
          })),
        })),
      ),
    workers: (text) =>
      this.workforce.list(this.page(text)).pipe(
        map(({ items, total }) => ({
          total,
          hits: items.map((item) => ({
            title: item.fullName,
            sub: line(item.designation, item.employeeNumber, item.currentProjectName),
            link: ['/workers', item.id],
          })),
        })),
      ),
    deliveries: (text) =>
      this.receiving.listOrders(this.page(text)).pipe(
        map(({ items, orderCount }) => ({
          total: orderCount,
          hits: items.map((item) => ({
            title: line(item.number, item.supplierName),
            sub: line(
              expectedWords(item.expectedDate, daysLate(item, todayIn(this.session.timeZoneId()))),
              `for ${placeOf(item)}`,
            ),
            link: ['/receiving', item.id],
          })),
        })),
      ),
    stock: (text) =>
      this.inventory.list(this.page(text)).pipe(
        map(({ items, total }) => ({
          total,
          hits: items.map((item) => ({
            title: item.description,
            sub: line(
              item.brand,
              item.serialNumber,
              quantityWithUnit(item.totalQuantity, item.unit),
            ),
            link: ['/stock', item.id],
          })),
        })),
      ),
    suppliers: (text) =>
      this.purchasing.listSuppliers(this.page(text)).pipe(
        map(({ items, total }) => ({
          total,
          hits: items.map((item) => ({
            title: item.name,
            sub: line(
              item.isSupplier ? 'Supplier' : null,
              item.isSubcontractor ? 'Subcontractor' : null,
              item.contactPerson,
            ),
            link: ['/purchasing/suppliers', item.id],
          })),
        })),
      ),
  };

  /** The first few rows of a list, with none of the list's own filters set. */
  private page(search: string) {
    return {
      search,
      page: 1,
      pageSize: HITS_PER_GROUP,
      status: '' as const,
      projectId: '',
      supplierId: '',
      kind: '',
      includeArchived: false,
      category: '',
      inWarehouse: false,
    };
  }

  private money(minor: number): string {
    return formatMoney(minor, this.session.currencyCode());
  }
}

import { Permission } from '../../core/session/permissions';
import { IconName } from '../../shared/ui/icon/icon';

export type SearchScopeKey =
  | 'projects'
  | 'orders'
  | 'subcontracts'
  | 'bills'
  | 'workers'
  | 'deliveries'
  | 'stock'
  | 'suppliers';

/** One list the search looks through. Its server endpoint applies the same rules as the list itself, so nothing new becomes visible. */
export interface SearchScope {
  readonly key: SearchScopeKey;
  readonly heading: string;
  /** The word for it inside a sentence, when the heading is too long for one. */
  readonly short?: string;
  readonly icon: IconName;
  readonly permission: string;
  /** The list that shows every match, when it can be opened with a search in its address. */
  readonly list: string | null;
}

/** In the order the results are shown. */
export const SEARCH_SCOPES: readonly SearchScope[] = [
  {
    key: 'projects',
    heading: 'Projects',
    icon: 'building',
    permission: Permission.projectsRead,
    list: '/projects',
  },
  {
    key: 'orders',
    heading: 'Purchase orders',
    icon: 'cart',
    permission: Permission.purchasingRead,
    list: '/purchasing',
  },
  {
    key: 'subcontracts',
    heading: 'Subcontracts',
    icon: 'contract',
    permission: Permission.subcontractsRead,
    list: '/subcontracts',
  },
  {
    key: 'bills',
    heading: 'Client bills',
    icon: 'receipt',
    permission: Permission.billingRead,
    list: null,
  },
  {
    key: 'workers',
    heading: 'Workers',
    icon: 'user',
    permission: Permission.workforceRead,
    list: '/workers',
  },
  {
    key: 'deliveries',
    heading: 'Deliveries to come',
    icon: 'truck',
    permission: Permission.receivingRecord,
    list: '/receiving',
  },
  {
    key: 'stock',
    heading: 'Stock',
    icon: 'stock',
    permission: Permission.inventoryRead,
    list: '/stock',
  },
  {
    key: 'suppliers',
    heading: 'Suppliers and subcontractors',
    short: 'suppliers',
    icon: 'truck',
    permission: Permission.suppliersRead,
    list: '/purchasing/suppliers',
  },
];

/** The words of the search box, most asked for first. */
const HINT: readonly (readonly [string, string])[] = [
  [Permission.purchasingRead, 'orders'],
  [Permission.billingRead, 'bills'],
  [Permission.workforceRead, 'people'],
  [Permission.receivingRecord, 'deliveries'],
  [Permission.inventoryRead, 'stock'],
  [Permission.projectsRead, 'projects'],
];

/** "Search orders, bills, people": the first three things this person can find. */
export function searchHint(can: (permission: string) => boolean): string {
  const words = HINT.filter(([permission]) => can(permission)).map(([, word]) => word);
  return words.length > 0 ? `Search ${words.slice(0, 3).join(', ')}` : 'Search';
}

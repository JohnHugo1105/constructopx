export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface Option {
  id: string;
  name: string;
  loan?: boolean;
  canChargeJob?: boolean;
}
export interface Feature {
  code: string;
  name: string;
  description: string;
  monthlyMinor: number | null;
  included: boolean;
  unavailableReason?: string | null;
}
export interface Order {
  id: string;
  version: number;
  months: number;
  totalMinor: number;
  modules: string[];
  breakdown: string;
  endsAtUtc: string | null;
}
export interface Plan {
  features: Feature[];
  active: string[];
  pending: Order | null;
  latest: Order | null;
  instructions: string | null;
}
export interface Quote {
  quoteKey: string;
  totalMinor: number;
  savingsMinor: number;
  bundle: string | null;
  breakdown: string;
  modules: string[];
  months: number;
}
export interface AccountAmounts {
  cashMinor: number;
  gCashMinor: number;
  bankMinor: number;
}
export interface Summary {
  date: string;
  jobs: number;
  salesMinor: number;
  internalMinor: number;
  contributionMinor: number;
  outstandingMinor: number;
  overdueMinor: number;
  pendingMinor: number;
  collectionsMinor: number;
  expensesMinor: number;
  netMinor: number;
  fundingMinor: number;
  dueMinor: number;
  expected: AccountAmounts | null;
  counted: AccountAmounts | null;
  variance: AccountAmounts | null;
  collections: AccountAmounts;
  closedThrough: string | null;
  explanation: string | null;
}
export interface Job {
  id: string;
  number: string;
  version: number;
  customer: string;
  department: string;
  description: string;
  kind: 'Internal' | 'Counter' | 'Account';
  stage: 'Received' | 'InProgress' | 'Ready' | 'Released' | 'Void';
  date: string;
  due: string | null;
  promised: string | null;
  statement: string | null;
  reference: string | null;
  notes: string | null;
  address: string | null;
  tin: string | null;
  amountMinor: number;
  paidMinor: number;
  pendingMinor: number;
  outstandingMinor: number;
  contributionMinor: number | null;
  issuedMinor: number;
  voidReason: string | null;
  quantity: number;
  unit: string;
  unitPriceMinor: number;
  discountMinor: number;
}
export interface Statement {
  company: string;
  number: string;
  date: string;
  jobs: Job[];
  totalMinor: number;
  paidMinor: number;
  balanceMinor: number;
  balanceInWords: string;
}
export interface Entry {
  id: string;
  version: number;
  state: 'Posted' | 'Pending' | 'Returned' | 'Void';
  kind: string;
  description: string;
  account: string;
  destination: string | null;
  department: string | null;
  payee: string | null;
  date: string;
  due: string | null;
  amountMinor: number;
  reference: string | null;
  reason: string | null;
  postedOn: string | null;
  reversedOn: string | null;
}
export interface Account {
  customer: string;
  tin: string | null;
  balanceMinor: number;
  pendingMinor: number;
  overdueMinor: number;
}
export interface Department {
  collections: AccountAmounts;
  department: string;
  salesMinor: number;
  jobs: number;
  internalMinor: number;
  contributionMinor: number;
  directCostMinor: number;
}
export interface Supply {
  id: string;
  version: number;
  employee: string;
  item: string;
  unit: string;
  department: string;
  date: string;
  due: string | null;
  quantity: number;
  outstanding: number;
  loan: boolean;
  returnedOn: string | null;
  inspection: string | null;
  jobNumber: string | null;
}

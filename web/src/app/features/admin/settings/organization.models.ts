/** Whether budgets and actual costs are compared with or without VAT. */
export type VarianceBasis = 'IncludingVat' | 'ExcludingVat';

/**
 * The currencies a company can choose, as ISO codes with their English names. The server checks against the same list
 * (`Organization.SupportedCurrencies`); a currency already saved stays selectable even if it is not here.
 */
export const SUPPORTED_CURRENCIES: readonly { readonly code: string; readonly name: string }[] = [
  { code: 'PHP', name: 'Philippine peso' },
  { code: 'USD', name: 'US dollar' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'Pound sterling' },
  { code: 'JPY', name: 'Japanese yen' },
  { code: 'AUD', name: 'Australian dollar' },
  { code: 'CAD', name: 'Canadian dollar' },
  { code: 'NZD', name: 'New Zealand dollar' },
  { code: 'SGD', name: 'Singapore dollar' },
  { code: 'HKD', name: 'Hong Kong dollar' },
  { code: 'CNY', name: 'Chinese yuan' },
  { code: 'KRW', name: 'South Korean won' },
  { code: 'INR', name: 'Indian rupee' },
  { code: 'MYR', name: 'Malaysian ringgit' },
  { code: 'THB', name: 'Thai baht' },
  { code: 'IDR', name: 'Indonesian rupiah' },
  { code: 'VND', name: 'Vietnamese dong' },
  { code: 'AED', name: 'UAE dirham' },
  { code: 'SAR', name: 'Saudi riyal' },
];

/** The company's settings, as `GET /api/organization` returns them. Rates are in basis points (1,200 is 12%). */
export interface Organization {
  readonly id: string;
  readonly name: string;
  readonly currencyCode: string;
  readonly vatRateBps: number;
  readonly timeZoneId: string;
  /** Paid hours in a working day. */
  readonly hoursPerDay: number;
  /** Overtime pay as a share of the hourly rate, in basis points (12,500 is 125%). */
  readonly overtimeMultiplierBps: number;
  readonly varianceBasis: VarianceBasis;
  /** How many pay runs the company makes in a month (1 to 4). */
  readonly payrollRunsPerMonth: number;
  /** When a work day starts for the time clock, in minutes after midnight (240 is 04:00). */
  readonly timeClockDayStartMinutes: number;
  /** The unpaid break taken off a single time-clock stretch of 5 hours or more, in minutes (0 is none). */
  readonly unpaidBreakMinutes: number;
  /** A time-clock day's worked time is rounded to the nearest this many minutes (0 keeps the exact minutes). */
  readonly punchRoundingMinutes: number;
  readonly version: number;
}

export interface UpdateOrganizationRequest {
  readonly name: string;
  readonly currencyCode: string;
  readonly vatRateBps: number;
  readonly timeZoneId: string;
  readonly hoursPerDay: number;
  readonly overtimeMultiplierBps: number;
  readonly varianceBasis: VarianceBasis;
  readonly payrollRunsPerMonth: number;
  readonly timeClockDayStartMinutes: number;
  readonly unpaidBreakMinutes: number;
  readonly punchRoundingMinutes: number;
  readonly version: number;
}

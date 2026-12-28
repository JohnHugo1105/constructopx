import { TimeClockDayList, TimeClockDayRow } from './timeclock.models';

/** A clean day of one worker: in at 7:02 am, out at 5:03 pm, an hour of break. */
export const dayRow = (overrides: Partial<TimeClockDayRow> = {}): TimeClockDayRow => ({
  workerId: 'w1',
  workerName: 'Juan Dela Cruz',
  firstIn: '2026-10-31T23:02:00Z',
  firstInLocal: '07:02',
  lastOut: '2026-11-01T09:03:00Z',
  lastOutLocal: '17:03',
  breakMinutes: 60,
  regularHours: 8,
  proposedOvertimeHours: 0,
  nightHours: 0,
  exceptions: [],
  alreadyRecorded: false,
  canConfirm: true,
  isClean: true,
  scanStamp: 'fp1',
  punches: [
    {
      id: 's1',
      punchedAtUtc: '2026-10-31T23:02:00Z',
      localTime: '07:02',
      direction: 'In',
      source: 'Kiosk',
      deviceName: 'Main gate',
      notPostedHere: false,
      reason: null,
      version: 1,
    },
    {
      id: 's2',
      punchedAtUtc: '2026-11-01T09:03:00Z',
      localTime: '17:03',
      direction: 'Out',
      source: 'Manual',
      deviceName: null,
      notPostedHere: false,
      reason: 'Badge left at home',
      version: 1,
    },
  ],
  ...overrides,
});

/** One day of one project with these rows. */
export const dayOf = (
  items: readonly TimeClockDayRow[],
  overrides: Partial<TimeClockDayList> = {},
): TimeClockDayList => ({
  projectId: 'p1',
  projectName: 'Riverside Residences',
  projectArchived: false,
  workDate: '2026-11-01',
  items,
  total: items.length,
  page: 1,
  pageSize: 25,
  summary: {
    projectId: 'p1',
    daysWaiting: 1,
    rowsWaiting: items.length,
    rowsWithExceptions: 0,
    earliestDate: '2026-11-01',
  },
  ...overrides,
});

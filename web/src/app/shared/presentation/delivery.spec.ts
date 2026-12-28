import { formatDateWithWeekday } from './business-time';
import { daysLate, expectedWords, lateWords, presentDelivery } from './delivery';

const TODAY = '2026-12-28';
const waiting = { expectedDate: '2026-12-20', deliveryState: 'NotReceived' };

describe('a delivery in words', () => {
  it('is late once its day has passed and something is still to come', () => {
    expect(daysLate(waiting, TODAY)).toBe(8);
    expect(daysLate({ ...waiting, deliveryState: 'PartlyReceived' }, TODAY)).toBe(8);
  });

  it('is not late on its day, before it, without a date, or once everything is here', () => {
    expect(daysLate({ ...waiting, expectedDate: TODAY }, TODAY)).toBe(0);
    expect(daysLate({ ...waiting, expectedDate: '2027-01-05' }, TODAY)).toBe(0);
    expect(daysLate({ ...waiting, expectedDate: null }, TODAY)).toBe(0);
    expect(daysLate({ ...waiting, deliveryState: 'FullyReceived' }, TODAY)).toBe(0);
  });

  it('says it is late in place of how far it is, and keeps that some of it came', () => {
    expect(presentDelivery('NotReceived')).toMatchObject({
      label: 'Nothing delivered yet',
      tone: 'neutral',
    });
    expect(presentDelivery('NotReceived', 8)).toMatchObject({ label: 'Late', tone: 'danger' });
    expect(presentDelivery('PartlyReceived', 8).label).toBe('Late, partly delivered');
    expect(presentDelivery('FullyReceived').tone).toBe('success');
  });

  it('shows a state it does not know as it came', () => {
    expect(presentDelivery('InCustoms')).toEqual({
      label: 'InCustoms',
      tone: 'neutral',
      icon: 'info',
    });
  });

  it('says when it was expected and how long ago that was', () => {
    expect(expectedWords('2026-12-20', 8)).toBe('8 days late, expected 20 Dec 2026');
    expect(expectedWords('2027-01-05')).toBe('Expected 5 Jan 2027');
    expect(expectedWords('2027-01-05', 0, formatDateWithWeekday)).toBe('Expected Tue, 5 Jan 2027');
    expect(expectedWords(null)).toBe('No date given');
    expect(lateWords(1)).toBe('1 day late');
  });
});

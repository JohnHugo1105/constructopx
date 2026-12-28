import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SessionState } from '../../core/session/session-state';
import { settle, text, texts } from '../../testing/dom';
import { pageOf, signInForTest } from '../../testing/session-fixture';
import { BillingApi } from './billing-api';
import { receivables } from './billing.fixtures';
import { Receivables } from './billing.models';
import { ReceivablesLead } from './receivables-lead';

async function open(owed: Receivables) {
  const read = vi.fn(() => of(owed));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: BillingApi, useValue: { receivables: read } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController));
  const fixture = TestBed.createComponent(ReceivablesLead);
  await settle(fixture);
  return { root: fixture.nativeElement as HTMLElement, read };
}
const links = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('.actions a')).map((link) => [
    link.textContent!.trim(),
    link.getAttribute('href'),
  ]);

describe('ReceivablesLead', () => {
  it('leads with what is late, then what is owed in all, what is kept back and who to call first', async () => {
    const { root, read } = await open(receivables());

    // One row is enough: the list has the rest.
    expect(read).toHaveBeenCalledWith(1, 1);
    expect(text(root, 'h2')).toBe('₱976K is late from clients');
    expect(text(root, '.text')).toBe(
      'They owe ₱3.94M in all. Another ₱560K is kept as retention until the work is accepted.',
    );
    expect(text(root, '.why')).toBe('Riverside Residences owes all of it.');
    expect(links(root)).toEqual([
      ['Open its bills', '/projects/p1/billing'],
      ['All client bills', '/billing'],
    ]);
  });

  it('names the one that owes most when several do', async () => {
    const [row] = receivables().rows.items;
    const { root } = await open(
      receivables({
        outstandingMinor: 500_000_000,
        rows: pageOf([{ ...row!, outstandingMinor: 394_000_000, overdueMinor: 97_600_000 }], 3),
      }),
    );

    expect(text(root, '.why')).toBe(
      'Riverside Residences owes the most: ₱3.94M, ₱976K of it late.',
    );
    expect(texts(root, '.strip span')).toEqual(['Client bills', '3 projects with money to come']);
    TestBed.resetTestingModule();

    const allLate = await open(
      receivables({
        outstandingMinor: 500_000_000,
        rows: pageOf([{ ...row!, outstandingMinor: 394_000_000, overdueMinor: 394_000_000 }], 3),
      }),
    );
    expect(text(allLate.root, '.why')).toBe(
      'Riverside Residences owes the most: ₱3.94M, all of it late.',
    );
  });

  it('is calm when nothing is late, and says so when nothing is owed', async () => {
    const calm = await open(receivables({ overdueMinor: 0, retentionHeldMinor: 0 }));
    expect(text(calm.root, 'h2')).toBe('Clients owe you ₱3.94M, none of it late');
    expect(calm.root.querySelector('.text p')).toBeNull();
    TestBed.resetTestingModule();

    const none = await open(
      receivables({
        outstandingMinor: 0,
        overdueMinor: 0,
        retentionHeldMinor: 0,
        rows: pageOf([]),
      }),
    );
    expect(texts(none.root, '.strip span')).toEqual(['Client bills']);
    expect(text(none.root, 'h2')).toBe('No client owes you anything right now');
    expect(none.root.querySelector('app-ruler')).toBeNull();
    expect(links(none.root)).toEqual([['All client bills', '/billing']]);
  });
});

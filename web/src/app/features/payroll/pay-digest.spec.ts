import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { settle, text, texts } from '../../testing/dom';
import { pageOf, signInForTest } from '../../testing/session-fixture';
import { PayDigest } from './pay-digest';
import { PayrollApi } from './payroll-api';
import { listRun } from './payroll.fixtures';

async function open(answer: () => Observable<unknown>, permissions = [Permission.payrollRun]) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PayrollApi, useValue: { list: answer } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['HrOfficer'],
    permissions,
  });
  const fixture = TestBed.createComponent(PayDigest);
  await settle(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('PayDigest', () => {
  it('says where the latest payroll stands and what goes out', async () => {
    const root = await open(() => of(pageOf([listRun({ status: 'Draft' })])));

    expect(text(root, '.digest')).toContain('Prepared, not approved yet');
    expect(text(root, '.digest')).toContain('receive');
    expect(text(root, '.money')).toMatch(/^₱/);
  });

  it('names no pay for a voided one, and leads to the next', async () => {
    const root = await open(() => of(pageOf([listRun({ status: 'Voided' })])));

    expect(text(root, '.digest')).toContain('Voided');
    expect(root.querySelector('.money')).toBeNull();
    expect(texts(root, '.digest a')).toEqual(['Open this payroll', 'Prepare a payroll']);
    TestBed.resetTestingModule();

    const reader = await open(() => of(pageOf([listRun({ status: 'Voided' })])), []);
    expect(texts(reader, '.digest a')).toEqual(['Open this payroll']);
  });

  it('offers to try again instead of saying there is none', async () => {
    const failure = new ApiError({ status: 503, title: 'Something went wrong', detail: '' });
    const root = await open(() => throwError(() => failure));

    expect(root.textContent).not.toContain('No payroll yet');
    expect(texts(root, 'button')).toEqual(['Try again']);
  });
});

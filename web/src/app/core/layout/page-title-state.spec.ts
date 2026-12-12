import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signInForTest } from '../../testing/session-fixture';
import { SessionState } from '../session/session-state';
import { AppTitleStrategy } from './app-title-strategy';
import { PageTitleState } from './page-title-state';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: TitleStrategy, useExisting: AppTitleStrategy },
      provideRouter([
        { path: 'payroll', title: 'Payroll', component: Blank },
        { path: 'quiet', component: Blank },
      ]),
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    organizationName: 'Acme Builders',
  });
  return { state: TestBed.inject(PageTitleState), browser: TestBed.inject(Title), harness: await RouterTestingHarness.create() };
}

describe('page title', () => {
  it('names the page from its route while the page is still loading, instead of the company', async () => {
    const { state, browser, harness } = await setup();

    await harness.navigateByUrl('/payroll');
    TestBed.tick();

    expect(state.title()).toBe('Payroll');
    expect(browser.getTitle()).toBe('Payroll - Acme Builders');
  });

  it('lets the page’s own heading win once it is drawn, and falls back to the route when that heading goes away', async () => {
    const { state, harness } = await setup();
    await harness.navigateByUrl('/payroll');
    const owner = {};

    state.set(owner, 'Payroll run 12 Nov to 25 Nov');
    expect(state.title()).toBe('Payroll run 12 Nov to 25 Nov');

    state.release(owner);
    expect(state.title()).toBe('Payroll');
  });

  it('has no title for a route that names none, so the shell shows the company name', async () => {
    const { state, browser, harness } = await setup();

    await harness.navigateByUrl('/quiet');
    TestBed.tick();

    expect(state.title()).toBe('');
    expect(browser.getTitle()).toBe('Acme Builders');
  });
});

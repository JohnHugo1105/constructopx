import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signInForTest } from '../../testing/session-fixture';
import { Permission } from '../session/permissions';
import { SessionState } from '../session/session-state';
import { PageTitleState } from './page-title-state';
import { SectionState } from './section-state';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

async function setup(permissions?: readonly string[]) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', component: Blank }]),
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    permissions ? { permissions } : {},
  );
  const harness = await RouterTestingHarness.create();
  return { harness, section: TestBed.inject(SectionState), page: TestBed.inject(PageTitleState) };
}

describe('SectionState', () => {
  it('heads a list with its section’s name and offers the section’s other lists', async () => {
    const { harness, section, page } = await setup();
    page.set({}, 'Client bills');

    await harness.navigateByUrl('/billing?page=2');

    expect(section.path()).toBe('/billing');
    expect(section.heading()).toBe('Money');
    expect(section.tabs()?.tabs.map((tab) => tab.label)).toContain('Client bills');
  });

  it('heads a record with its own title', async () => {
    const { harness, section, page } = await setup();
    page.set({}, 'Client bill BILL-0002');

    await harness.navigateByUrl('/billing/bills/2');

    expect(section.heading()).toBe('Client bill BILL-0002');
    expect(section.tabs()).toBeNull();
  });

  it('keeps the page’s own title for someone who can open only one list of the section', async () => {
    const { harness, section, page } = await setup([Permission.billingRead]);
    page.set({}, 'Client bills');

    await harness.navigateByUrl('/billing');

    expect(section.heading()).toBe('Client bills');
  });
});

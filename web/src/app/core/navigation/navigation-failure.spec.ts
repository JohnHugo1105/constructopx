import { TestBed } from '@angular/core/testing';
import { NavigationError, Router } from '@angular/router';
import { NavigationFailure } from './navigation-failure';

const failure = (error: unknown, url = '/payroll/4') => new NavigationError(1, url, error);

describe('NavigationFailure', () => {
  beforeEach(() => window.sessionStorage.clear());

  function setup() {
    const navigateByUrl = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { navigateByUrl } }] });
    return { service: TestBed.inject(NavigationFailure), navigateByUrl };
  }

  it('shows the page that could not open when the connection dropped', () => {
    const { service } = setup();

    service.handle(failure(new Error('Network down')));

    expect(service.failedUrl()).toBe('/payroll/4');
  });

  it('tries again by opening the same address, and closes the notice', async () => {
    const { service, navigateByUrl } = setup();
    service.handle(failure(new Error('Network down')));

    await service.retry();

    expect(navigateByUrl).toHaveBeenCalledWith('/payroll/4');
    expect(service.failedUrl()).toBeNull();
  });

  it('closes the notice without opening anything', () => {
    const { service, navigateByUrl } = setup();
    service.handle(failure(new Error('Network down')));

    service.dismiss();

    expect(service.failedUrl()).toBeNull();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows the notice instead of reloading when a reload was just tried, so there is no loop', () => {
    window.sessionStorage.setItem('copx.staleReleaseReloadAt', String(Date.now()));
    const { service } = setup();

    service.handle(failure(new TypeError('Failed to fetch dynamically imported module: https://x/a.js')));

    expect(service.failedUrl()).toBe('/payroll/4');
  });
});

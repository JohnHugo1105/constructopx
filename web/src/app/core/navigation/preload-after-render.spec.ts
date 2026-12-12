import { TestBed } from '@angular/core/testing';
import { Route } from '@angular/router';
import { Observable, of } from 'rxjs';
import { PreloadAfterRender, connectionAllowsPreload } from './preload-after-render';

describe('connectionAllowsPreload', () => {
  it('allows it where the browser says nothing about the connection', () => {
    expect(connectionAllowsPreload(undefined)).toBe(true);
    expect(connectionAllowsPreload({})).toBe(true);
  });

  it('allows it on a good connection', () => {
    expect(connectionAllowsPreload({ effectiveType: '4g' })).toBe(true);
    expect(connectionAllowsPreload({ effectiveType: '3g', saveData: false })).toBe(true);
  });

  it('does not spend data when the person asked to save it', () => {
    expect(connectionAllowsPreload({ saveData: true, effectiveType: '4g' })).toBe(false);
  });

  it('does not load in the background on a very slow connection', () => {
    expect(connectionAllowsPreload({ effectiveType: '2g' })).toBe(false);
    expect(connectionAllowsPreload({ effectiveType: 'slow-2g' })).toBe(false);
  });
});

describe('PreloadAfterRender', () => {
  const setConnection = (value: unknown) =>
    Object.defineProperty(navigator, 'connection', { value, configurable: true });
  afterEach(() => setConnection(undefined));

  const strategy = () => TestBed.inject(PreloadAfterRender);

  it('leaves a route without lazy children alone', () => {
    const load = vi.fn(() => of('loaded'));

    strategy().preload({ path: 'x' } as Route, load);

    expect(load).not.toHaveBeenCalled();
  });

  it('loads a lazy feature once the browser is idle', async () => {
    const load = vi.fn(() => of('loaded'));
    const route = { path: 'payroll', loadChildren: () => [] } as Route;

    const result = await new Promise((resolve) =>
      (strategy().preload(route, load) as Observable<unknown>).subscribe({ next: resolve }),
    );

    expect(result).toBe('loaded');
    expect(load).toHaveBeenCalledOnce();
  });

  it('does not load while data saving is on', () => {
    setConnection({ saveData: true });
    const load = vi.fn(() => of('loaded'));

    strategy().preload({ path: 'payroll', loadChildren: () => [] } as Route, load);

    expect(load).not.toHaveBeenCalled();
  });
});

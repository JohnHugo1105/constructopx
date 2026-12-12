import { isStaleReleaseError, reloadForNewRelease } from './stale-release-reload';

describe('stale release', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('recognises a page file that no longer exists, in the wording of each browser', () => {
    expect(isStaleReleaseError(new TypeError('Failed to fetch dynamically imported module: https://x/chunk-1.js'))).toBe(true);
    expect(isStaleReleaseError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isStaleReleaseError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isStaleReleaseError('Loading chunk 7 failed.')).toBe(true);
  });

  it('does not take another failure for an old copy', () => {
    expect(isStaleReleaseError(new Error('Network down'))).toBe(false);
    expect(isStaleReleaseError(null)).toBe(false);
    expect(isStaleReleaseError({ message: 'Failed to fetch dynamically imported module' })).toBe(false);
  });

  it('reloads once', () => {
    const reload = vi.fn();

    expect(reloadForNewRelease(reload, () => 1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not reload again within a minute, so a real outage is not a reload loop', () => {
    const reload = vi.fn();
    reloadForNewRelease(reload, () => 1_000_000);

    expect(reloadForNewRelease(reload, () => 1_059_000)).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('may reload again after a minute', () => {
    const reload = vi.fn();
    reloadForNewRelease(reload, () => 1_000_000);

    expect(reloadForNewRelease(reload, () => 1_061_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('leaves the page alone when it cannot remember the last reload', () => {
    const broken = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const reload = vi.fn();

    expect(reloadForNewRelease(reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    broken.mockRestore();
  });
});

const RELOAD_KEY = 'copx.staleReleaseReloadAt';
const RELOAD_GAP_MS = 60_000;

/**
 * A page of the app is loaded the first time it is opened, from a file named for the release. When the app was updated after this
 * browser last loaded it, that file no longer exists and the page stays blank until a reload.
 */
export function isStaleReleaseError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed/i.test(
    message,
  );
}

/**
 * Reloads once so the browser picks up the newest release. A second failure within a minute is a real outage rather than an old
 * copy, so it does not reload again and the person is not caught in a loop. Returns whether it reloaded.
 */
export function reloadForNewRelease(
  reload: () => void = () => window.location.reload(),
  now: () => number = Date.now,
): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (now() - last < RELOAD_GAP_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(now()));
  } catch {
    // Without a place to remember the last reload there is no way to stop a loop, so leave the page as it is.
    return false;
  }
  reload();
  return true;
}

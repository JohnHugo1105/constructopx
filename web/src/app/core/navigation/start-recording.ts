import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

/** The mark in the address that asks a page to open its form straight away: "/tasks?new=1". */
export const START_RECORDING = { new: 1 } as const;

/**
 * Opens a page's form when the person arrives through the Record button, also while the page is already open. The mark is dropped from
 * the address at once, so a reload or the back button shows the page itself. Call it in a component's constructor.
 */
export function whenAskedToRecord(open: () => void): void {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
    if (!params.has('new')) return;
    void router.navigate([], {
      relativeTo: route,
      queryParams: { new: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    open();
  });
}

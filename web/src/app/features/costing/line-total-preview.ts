import { InjectionToken, Injector, Signal, inject, runInInjectionContext } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, catchError, debounceTime, defer, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { CostingApi } from './costing-api';

/** How long typing must pause before the server is asked for the line total. Tests set it to 0. */
export const LINE_TOTAL_DELAY_MS = new InjectionToken<number>('LINE_TOTAL_DELAY_MS', {
  providedIn: 'root',
  factory: () => 250,
});

export interface LineFigures {
  readonly quantity: number | null | undefined;
  readonly unitCostMinor: number | null | undefined;
}

/**
 * The "Line total (preview)" of a line being typed: the server's own quantity-times-cost, rounded as a saved line is, asked for
 * once typing pauses so the form never repeats the rounding rule itself. It is null while the figures do not make a line, and
 * stays on the last answer if the server cannot be reached (the saved figure still comes from the server when the line is saved).
 *
 * Call it with an injector (a component's own, from a field initializer or from `ngOnInit`).
 */
export function lineTotalPreview(figures: Observable<LineFigures>, injector: Injector): Signal<number | null> {
  return runInInjectionContext(injector, () => {
    const api = inject(CostingApi);
    const delay = inject(LINE_TOTAL_DELAY_MS);
    return toSignal(
      figures.pipe(
        map((value): LineFigures | null =>
          value.quantity != null && value.quantity > 0 && value.unitCostMinor != null && value.unitCostMinor >= 0
            ? value
            : null,
        ),
        debounceTime(delay),
        distinctUntilChanged((a, b) => a?.quantity === b?.quantity && a?.unitCostMinor === b?.unitCostMinor),
        switchMap((value) =>
          value
            ? defer(() => api.lineTotal(value.quantity as number, value.unitCostMinor as number)).pipe(
                map((answer) => answer.totalMinor),
                catchError(() => of(null)),
              )
            : of(null),
        ),
      ),
      { initialValue: null, injector },
    );
  });
}

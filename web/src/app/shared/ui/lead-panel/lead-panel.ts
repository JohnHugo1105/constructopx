import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let panels = 0;

/**
 * The one deep blue panel a page leads with: where it is about, the answer as a sentence, one line more, a ruler, and the next step. A
 * page has at most one. Slots: `[leadText]`, the ruler (default), `[leadWhy]` and `[leadActions]`.
 */
@Component({
  selector: 'app-lead-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lead" [attr.aria-labelledby]="id + '-title'" [attr.aria-busy]="loading()">
      <svg class="grid" aria-hidden="true">
        <defs>
          <pattern [attr.id]="id" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M28 0H0V28" fill="none" stroke="#fff" stroke-opacity=".055" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" [attr.fill]="'url(#' + id + ')'" />
      </svg>
      @if (loading()) {
        <h2 class="visually-hidden" [id]="id + '-title'">{{ title() }}</h2>
        <span class="ghost ghost--strip"></span>
        <span class="ghost ghost--title"></span>
        <span class="ghost ghost--bar"></span>
      } @else {
        <div>
          @if (strip().length > 0) {
            <p class="strip">
              @for (fact of strip(); track $index) {
                <span>{{ fact }}</span>
              }
            </p>
          }
          <h2 class="title" [id]="id + '-title'">{{ title() }}</h2>
          <div class="text"><ng-content select="[leadText]" /></div>
        </div>
        <ng-content />
        <div class="foot">
          <div class="why"><ng-content select="[leadWhy]" /></div>
          <div class="actions"><ng-content select="[leadActions]" /></div>
        </div>
      }
    </section>
  `,
  styleUrl: './lead-panel.scss',
})
export class LeadPanel {
  readonly title = input.required<string>();
  /** Short facts above the title: what it is about first, then where it stands. */
  readonly strip = input<readonly string[]>([]);
  /** Keeps the panel's place while its figures load. */
  readonly loading = input(false);

  protected readonly id = `lead-${++panels}`;
}

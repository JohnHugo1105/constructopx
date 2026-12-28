import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/notifications/toast-service';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDate } from '../../shared/presentation/business-time';
import { formatMoney } from '../../shared/presentation/money';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { MoreMenu } from '../../shared/ui/menu/more-menu';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { BondActionDialog, BondStep } from './bond-action-dialog';
import { BondFormDialog } from './bond-form-dialog';
import { BondState } from './bond-state';
import {
  bondActions,
  bondLook,
  bondTitle,
  directionWords,
  expiredAgo,
  historyLine,
  needsAttention,
} from './bonds-presentation';
import { Bond } from './bonds.models';

type OpenDialog = BondStep | 'edit';

/**
 * One bond: where it stands, its amount and what its dates mean, its details, and its history. The one next step leads when the bond has
 * lapsed or is about to (Extend bond), with releasing beside it and the rest under "More". A person who may only read, or a bond on an
 * archived project, sees no buttons. A bond changes no money figure anywhere, and the page says so.
 */
@Component({
  selector: 'app-bond-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    PageHeader,
    ApiErrorAlert,
    Button,
    MoreMenu,
    Skeleton,
    StatusChip,
    BondActionDialog,
    BondFormDialog,
  ],
  providers: [BondState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      [title]="title()"
      [description]="view()?.about ?? ''"
      backLabel="All bonds"
      [backLink]="['/bonds']"
    />

    @switch (state.status()) {
      @case ('loading') {
        <app-skeleton [lines]="4" label="Loading bond" />
      }
      @case ('error') {
        <div class="stack">
          <app-api-error-alert
            [error]="state.error()"
            [allowRetry]="!state.error()?.isNotFound"
            reloadLabel="Try again"
            (reload)="reload()"
          />
          <p><a appButton routerLink="/bonds">Back to bonds</a></p>
        </div>
      }
      @case ('ready') {
        @if (view(); as info) {
          <div class="stack stack--flow" [attr.aria-busy]="state.refreshing()">
            <div class="split">
              <div class="stack split__lead">
                <section class="panel" aria-label="Where this bond stands">
                  <div class="panel__body verdict">
                    <div class="cluster">
                      <app-status-chip
                        [label]="info.look.label"
                        [tone]="info.look.tone"
                        [icon]="info.look.icon"
                      />
                    </div>
                    <p class="verdict__amount">{{ info.amount }}</p>
                    <p class="text-muted">{{ info.meaning }}</p>
                    @if (info.archivedNote) {
                      <p class="text-muted">{{ info.archivedNote }}</p>
                    }
                    @if (hasSteps() && viewport.isDesktop()) {
                      <div class="verdict__steps"><ng-container [ngTemplateOutlet]="steps" /></div>
                    }
                  </div>
                </section>
              </div>

              <div class="stack">
                <section class="panel" aria-labelledby="details-heading">
                  <div class="panel__head">
                    <h2 id="details-heading" class="panel__title">Bond details</h2>
                  </div>
                  <dl class="panel__body sum-list facts">
                    <div>
                      <dt>Valid until</dt>
                      <dd>{{ info.validUntil }}</dd>
                    </div>
                    <div>
                      <dt>Issued on</dt>
                      <dd>{{ info.issuedOn }}</dd>
                    </div>
                    <div>
                      <dt>Guaranteed by</dt>
                      <dd>{{ info.issuer }}</dd>
                    </div>
                    <div>
                      <dt>Bond number</dt>
                      <dd>{{ info.number }}</dd>
                    </div>
                    <div>
                      <dt>Project</dt>
                      <dd>
                        <a [routerLink]="['/projects', info.projectId]">{{ info.projectName }}</a>
                      </dd>
                    </div>
                    @if (info.note) {
                      <div>
                        <dt>Note</dt>
                        <dd>{{ info.note }}</dd>
                      </div>
                    }
                  </dl>
                  <p class="rows__note">A bond is not counted in any cost or bill.</p>
                </section>

                <section class="panel" aria-labelledby="history-heading">
                  <div class="panel__head">
                    <h2 id="history-heading" class="panel__title">History</h2>
                  </div>
                  <ul class="rows">
                    @for (line of info.history; track line.id) {
                      <li class="list-row list-row--plain list-row--still">
                        <div class="list-row__text">
                          <p class="list-row__title">{{ line.title }}</p>
                          <p class="list-row__sub">{{ line.meta }}</p>
                          @if (line.note) {
                            <p>{{ line.note }}</p>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                </section>
              </div>
            </div>

            @if (hasSteps() && !viewport.isDesktop()) {
              <div class="action-bar"><ng-container [ngTemplateOutlet]="steps" /></div>
            }
          </div>

          <ng-template #steps>
            @if (actions(); as can) {
              @if (can.extend) {
                <button
                  appButton
                  [variant]="info.attention ? 'primary' : 'secondary'"
                  type="button"
                  (click)="open.set('extend')"
                >
                  Extend bond
                </button>
              }
              @if (can.release) {
                <button appButton type="button" (click)="open.set('release')">Release bond</button>
              }
              @if (can.edit || can.markCalled) {
                <app-more-menu label="More bond actions">
                  @if (can.edit) {
                    <button type="button" class="menu__item" (click)="open.set('edit')">
                      Change details
                    </button>
                  }
                  @if (can.markCalled) {
                    <button type="button" class="menu__item" (click)="open.set('call')">
                      Mark as called
                    </button>
                  }
                  @if (can.voidBond) {
                    <button
                      type="button"
                      class="menu__item menu__item--danger"
                      (click)="open.set('void')"
                    >
                      Void bond
                    </button>
                  }
                </app-more-menu>
              } @else if (can.voidBond) {
                <button appButton type="button" (click)="open.set('void')">Void bond</button>
              }
            }
          </ng-template>
        }
      }
    }

    @if (state.status() === 'ready') {
      @switch (open()) {
        @case ('edit') {
          <app-bond-form-dialog
            [bond]="state.bond()"
            (saved)="done($event, 'Bond details saved.')"
            (dismissed)="open.set(null)"
            (reloaded)="reload()"
          />
        }
        @case ('extend') {
          <app-bond-action-dialog
            step="extend"
            [bond]="state.bond()"
            (done)="done($event, 'Bond extended.')"
            (dismissed)="open.set(null)"
            (reloaded)="reload()"
          />
        }
        @case ('release') {
          <app-bond-action-dialog
            step="release"
            [bond]="state.bond()"
            (done)="done($event, 'Bond released.')"
            (dismissed)="open.set(null)"
            (reloaded)="reload()"
          />
        }
        @case ('call') {
          <app-bond-action-dialog
            step="call"
            [bond]="state.bond()"
            (done)="done($event, 'Bond marked as called.')"
            (dismissed)="open.set(null)"
            (reloaded)="reload()"
          />
        }
        @case ('void') {
          <app-bond-action-dialog
            step="void"
            [bond]="state.bond()"
            (done)="done($event, 'Bond voided.')"
            (dismissed)="open.set(null)"
            (reloaded)="reload()"
          />
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .facts > div {
      padding: 6px 0;
      border-bottom: 0;
    }

    .facts dd {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class BondPage {
  /** Bound from the route (`/bonds/:id`). */
  readonly id = input.required<string>();

  protected readonly state = inject(BondState);
  protected readonly viewport = inject(Viewport);
  private readonly session = inject(SessionState);
  private readonly toast = inject(ToastService);

  protected readonly open = signal<OpenDialog | null>(null);

  private readonly ready = computed(() =>
    this.state.status() === 'ready' ? this.state.bond() : null,
  );

  protected readonly title = computed(() => {
    const value = this.ready();
    return value ? bondTitle(value) : 'Bond';
  });

  protected readonly actions = computed(() => {
    const value = this.ready();
    return value ? bondActions(value, this.session.can(Permission.bondsManage)) : null;
  });

  protected readonly hasSteps = computed(() => {
    const can = this.actions();
    return can !== null && Object.values(can).some(Boolean);
  });

  protected readonly view = computed(() => {
    const value = this.ready();
    if (!value) return null;
    const zone = this.session.timeZoneId();
    return {
      look: bondLook(value),
      about: `${directionWords(value)}, ${value.projectName}`,
      projectId: value.projectId,
      projectName: value.projectName,
      archivedNote: value.projectArchived
        ? 'This project is archived, so this bond can be read but not changed. Restore the project to change it.'
        : '',
      attention: needsAttention(value),
      meaning: meaning(value),
      amount: formatMoney(value.amountMinor, value.currencyCode),
      issuer: value.issuerName,
      number: value.bondNumber,
      validUntil: formatDate(value.validUntil),
      issuedOn: formatDate(value.issuedOn),
      note: value.note,
      history: value.history.map((event) => historyLine(event, zone)),
    };
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.state.load(id));
    });
  }

  protected done(bond: Bond, message: string): void {
    this.open.set(null);
    this.state.replace(bond);
    this.toast.success(message);
  }

  protected reload(): void {
    this.open.set(null);
    void this.state.reload();
  }
}

/** What the bond's state and dates mean for the person: what lapses and when, or how it ended. */
function meaning(bond: Bond): string {
  const until = formatDate(bond.validUntil);
  switch (bond.status) {
    case 'Released':
      return `Released on ${formatDate(bond.releasedOn)}.${bond.releaseNote ? ` ${bond.releaseNote}` : ''}`;
    case 'Called':
      return `Called on ${formatDate(bond.calledOn)}. ${bond.callNote ?? ''}`.trim();
    case 'Void':
      return `This bond was voided. Reason: ${bond.voidReason}`;
    default:
      if (bond.expiry === 'Expired' && bond.daysLeft !== null)
        return `${expiredAgo(bond.daysLeft)}, on ${until}, and still active. Extend it if the bank or surety renewed it, or release it if it is no longer needed.`;
      return needsAttention(bond)
        ? `It is valid until ${until}. Extend it if it needs to stay in force.`
        : `It is valid until ${until}.`;
  }
}

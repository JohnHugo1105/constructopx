import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { ReasonDialog } from '../../shared/ui/reason-dialog/reason-dialog';
import { SiteDiaryApi } from './site-diary-api';
import { reportDayLabel } from './site-diary-presentation';
import { DiaryEntry } from './site-diary.models';

/**
 * Voids a report that was written by mistake. A reason is required. The report stays on record with the reason, leaves the list and
 * frees its day, so a new report can be written for it.
 */
@Component({
  selector: 'app-diary-void-dialog',
  imports: [ReasonDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-reason-dialog
      title="Void this report"
      [message]="message()"
      reasonLabel="Why is it being voided?"
      requiredMessage="Say why this report is being voided."
      confirmLabel="Void report"
      reloadLabel="Reload reports"
      [perform]="perform"
      (done)="voided.emit($event)"
      (dismissed)="dismissed.emit()"
      (reloaded)="reloaded.emit()"
    />
  `,
})
export class DiaryVoidDialog {
  readonly projectId = input.required<string>();
  readonly entry = input.required<DiaryEntry>();

  readonly voided = output<DiaryEntry>();
  readonly dismissed = output<void>();
  readonly reloaded = output<void>();

  private readonly api = inject(SiteDiaryApi);

  protected message(): string {
    return `Void the report for ${reportDayLabel(this.entry().reportDate)}? It stays on record with your reason, and you can then write a new report for that day.`;
  }

  protected readonly perform = (reason: string) => {
    const entry = this.entry();
    return this.api.voidReport(this.projectId(), entry.reportDate, reason, entry.version);
  };
}

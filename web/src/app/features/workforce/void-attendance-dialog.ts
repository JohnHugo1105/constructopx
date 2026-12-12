import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { formatDate } from '../../shared/presentation/business-time';
import { ReasonDialog } from '../../shared/ui/reason-dialog/reason-dialog';
import { WorkforceApi } from './workforce-api';
import { AttendanceEntry } from './workforce.models';

/**
 * Removes one attendance entry, with a reason. The entry stays on record and is not paid; the worker reappears on the sheet so the
 * day can be recorded again. An entry a payroll run has taken is refused by the API, and its message is shown here.
 */
@Component({
  selector: 'app-void-attendance-dialog',
  imports: [ReasonDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-reason-dialog
      title="Remove this entry?"
      [message]="message()"
      reasonLabel="Why is it being removed?"
      requiredMessage="Say why the entry is being removed."
      confirmLabel="Remove entry"
      keepLabel="Keep entry"
      reloadLabel="Reload the day"
      [perform]="perform"
      (done)="voided.emit()"
      (dismissed)="dismissed.emit()"
      (reloaded)="reloaded.emit()"
    />
  `,
})
export class VoidAttendanceDialog {
  readonly entry = input.required<AttendanceEntry>();

  readonly voided = output<void>();
  readonly dismissed = output<void>();
  readonly reloaded = output<void>();

  private readonly api = inject(WorkforceApi);

  protected message(): string {
    const entry = this.entry();
    return `${entry.workerName}'s hours for ${formatDate(entry.workDate)} will be removed. They stay on record, are not paid, and the day can be recorded again.`;
  }

  protected readonly perform = (reason: string) => {
    const entry = this.entry();
    return this.api.voidAttendance(entry.id, { reason, version: entry.version });
  };
}

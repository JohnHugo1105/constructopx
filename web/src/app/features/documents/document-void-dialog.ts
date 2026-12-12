import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { ReasonDialog } from '../../shared/ui/reason-dialog/reason-dialog';
import { DocumentsApi } from './documents-api';
import { DocumentListItem, ProjectDocument } from './documents.models';

/** Voids a document with a reason. It is never deleted: it stays on the list as voided, and its files and links still open. */
@Component({
  selector: 'app-document-void-dialog',
  imports: [ReasonDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-reason-dialog
      title="Void this document?"
      [message]="message()"
      reasonLabel="Why is it being voided?"
      requiredMessage="Give a reason."
      confirmLabel="Void document"
      reloadLabel="Reload documents"
      [perform]="perform"
      (done)="done.emit($event)"
      (dismissed)="dismissed.emit()"
      (reloaded)="reloaded.emit()"
    />
  `,
})
export class DocumentVoidDialog {
  readonly document = input.required<DocumentListItem>();

  readonly done = output<ProjectDocument>();
  readonly dismissed = output<void>();
  readonly reloaded = output<void>();

  private readonly api = inject(DocumentsApi);

  protected message(): string {
    return `Use this when ${this.document().title} was added by mistake or is no longer in use. It stays on the list as voided, with your reason, and its files can still be downloaded.`;
  }

  protected readonly perform = (reason: string) => {
    const document = this.document();
    return this.api.voidDocument(document.id, reason, document.version);
  };
}

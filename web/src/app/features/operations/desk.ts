import { inject, signal } from '@angular/core';
import { asApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { formatDate, todayIn } from '../../shared/presentation/business-time';
import { formatMoney, parseMoneyInput } from '../../shared/presentation/money';
import { ClientRequestId } from '../../shared/request-id';
import { Command, OperationsApi } from './operations-api';

export function value(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim();
}
export function amount(data: FormData, name: string, optional = false) {
  const raw = value(data, name);
  const parsed = optional && !raw ? 0 : parseMoneyInput(raw);
  if (parsed === null)
    throw new InputProblem('Enter a valid peso amount with up to two decimal places.');
  return parsed;
}
export function fields(event: SubmitEvent) {
  event.preventDefault();
  return new FormData(event.target as HTMLFormElement);
}
class InputProblem extends Error {}

export abstract class Desk {
  readonly api = inject(OperationsApi);
  readonly session = inject(SessionState);
  readonly today = todayIn(this.session.timeZoneId());
  readonly money = (minor: number) => formatMoney(minor, 'PHP');
  readonly day = formatDate;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly requestId = new ClientRequestId();
  /** True while an entry form on the page holds typed work that is not saved; the entry forms set it on (input). */
  readonly unsaved = signal(false);
  async run(task: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await task();
    } catch (error) {
      const problem = asApiError(error);
      this.error.set(
        error instanceof InputProblem
          ? error.message
          : Object.values(problem.errors).flat().join(' ') || problem.detail,
      );
    } finally {
      this.busy.set(false);
    }
  }
  async save(path: Command, body: object) {
    const result = await this.api.save(path, body, this.requestId.current);
    this.requestId.renew();
    this.unsaved.set(false);
    this.notice.set('Saved.');
    return result.id;
  }
}

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  Account,
  Entry,
  Department,
  Job,
  Option,
  Order,
  Page,
  Plan,
  Quote,
  Statement,
  Summary,
  Supply,
} from './operations.models';

export type ListType = 'shop/jobs' | 'shop/payments' | 'cash/entries' | 'supplies/issues';
export type Query = Record<string, string | number | boolean>;
export type Command =
  | ListType
  | 'shop/jobs/change'
  | 'shop/statements'
  | 'shop/payments/change'
  | 'cash/entries/change'
  | 'cash/close'
  | 'supplies/returns';
@Injectable({ providedIn: 'root' })
export class OperationsApi {
  private readonly http = inject(HttpClient);
  private get<T>(path: string, params: Query = {}) {
    return firstValueFrom(this.http.get<T>('/api/' + path, { params }));
  }
  private post<T>(path: string, body: object) {
    return firstValueFrom(this.http.post<T>('/api/' + path, body));
  }
  plan() {
    return this.get<Plan>('subscription');
  }
  quote(modules: string[], months: number) {
    return this.post<Quote>('subscription/quote', { modules, months });
  }
  request(quote: Quote, clientRequestId: string) {
    return this.post<Order>('subscription/orders', {
      modules: quote.modules,
      months: quote.months,
      quoteKey: quote.quoteKey,
      clientRequestId,
    });
  }
  cancel(order: Order) {
    return this.post<void>('subscription/orders/' + order.id + '/cancel', {
      version: order.version,
    });
  }
  day(area: 'shop' | 'cash', date: string) {
    return this.get<Summary>(area + '/day', { date });
  }
  jobs(query: Query) {
    return this.get<Page<Job>>('shop/jobs', query);
  }
  entries(shop: boolean, query: Query) {
    return this.get<Page<Entry>>(shop ? 'shop/payments' : 'cash/entries', query);
  }
  departments(date: string, page: number) {
    return this.get<Page<Department>>('shop/departments', { date, page });
  }
  receivables(page: number) {
    return this.get<Page<Account>>('shop/receivables', { page });
  }
  statement(id: string) {
    return this.get<Statement>('shop/statements/' + id);
  }
  supplies(query: Query) {
    return this.get<Page<Supply>>('supplies/issues', query);
  }
  options(kind: 'employees' | 'items', search: string, page: number) {
    return this.get<Page<Option>>('supplies/' + kind, { search, page });
  }
  projects() {
    return this.get<Option[]>('projects/lookup');
  }
  save(path: Command, body: object, clientRequestId: string) {
    return this.post<{ id: string }>(path, { ...body, clientRequestId });
  }
  async export(kind: 'shop' | 'cash', params: Query) {
    const blob = await firstValueFrom(
      this.http.get('/api/' + kind + '/export', { params, responseType: 'blob' }),
    );
    const link = document.createElement('a');
    link.download = kind + '-register.csv';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

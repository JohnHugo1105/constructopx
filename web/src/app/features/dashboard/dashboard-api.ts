import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Dashboard } from './dashboard.models';

/** Projects listed at a time (the server's default for this report). */
export const DASHBOARD_PAGE_SIZE = 20;

/** The dashboard report endpoint. */
@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);

  /**
   * One page of the projects' budget against spent cost, worst first, with the totals of all of them. Archived projects are left out
   * unless asked for.
   */
  load(includeArchived: boolean, page = 1, pageSize = DASHBOARD_PAGE_SIZE): Observable<Dashboard> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (includeArchived) params = params.set('includeArchived', 'true');
    return this.http.get<Dashboard>('/api/reports/dashboard', { params });
  }
}

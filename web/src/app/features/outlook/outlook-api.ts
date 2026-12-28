import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ProjectListParams } from '../projects/projects.models';
import { CompanyOutlook, ProjectOutlook, ProjectStandings } from './outlook.models';

/** The outlook endpoints, one method each. */
@Injectable({ providedIn: 'root' })
export class OutlookApi {
  private readonly http = inject(HttpClient);

  /** The open project that needs a look first, and how many there are. */
  company(): Observable<CompanyOutlook> {
    return this.http.get<CompanyOutlook>('/api/reports/outlook');
  }

  project(id: string): Observable<ProjectOutlook> {
    return this.http.get<ProjectOutlook>(`/api/projects/${id}/outlook`);
  }

  /** One page of the projects with where each stands, the ones that need a look first, and the totals of all of them. */
  projects(params: ProjectListParams): Observable<ProjectStandings> {
    let query = new HttpParams().set('page', params.page).set('pageSize', params.pageSize);
    if (params.search) query = query.set('search', params.search);
    if (params.status) query = query.set('status', params.status);
    return this.http.get<ProjectStandings>('/api/reports/dashboard', { params: query });
  }
}

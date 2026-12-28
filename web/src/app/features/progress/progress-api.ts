import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PagedResult } from '../../core/api/paged-result';
import {
  EarnedValue,
  PreviewProgressRequest,
  Progress,
  ProgressLine,
  ProgressHistoryPage,
  RecordProgressRequest,
  RecordProgressResult,
} from './progress.models';

/** Small reports open every division and include all lines in the initial response. */
export const INLINE_LINE_LIMIT = 25;

/** The progress endpoints, one method each. */
@Injectable({ providedIn: 'root' })
export class ProgressApi {
  private readonly http = inject(HttpClient);

  /** Progress and earned value as of today. */
  get(projectId: string): Observable<Progress> {
    return this.http.get<Progress>(`/api/projects/${projectId}/progress`, {
      params: new HttpParams().set('inlineLineLimit', INLINE_LINE_LIMIT),
    });
  }

  /** One page of a division's lines (`null` for the lines with no division), as the report counts them. */
  lines(
    projectId: string,
    division: number | null,
    page: number,
    pageSize: number,
    asOf: string,
  ): Observable<PagedResult<ProgressLine>> {
    const params = new HttpParams()
      .set('division', division === null ? 'none' : String(division))
      .set('page', page)
      .set('pageSize', pageSize)
      .set('asOf', asOf);
    return this.http.get<PagedResult<ProgressLine>>(`/api/projects/${projectId}/progress/lines`, {
      params,
    });
  }

  /** The change history of one budget line, newest first. */
  history(budgetLineId: string, page: number, pageSize: number): Observable<ProgressHistoryPage> {
    const params = new HttpParams().set('page', page).set('pageSize', pageSize);
    return this.http.get<ProgressHistoryPage>(`/api/budget-lines/${budgetLineId}/progress`, {
      params,
    });
  }

  /** What the figures would be with these percentages. Nothing is recorded. */
  preview(projectId: string, request: PreviewProgressRequest): Observable<EarnedValue> {
    return this.http.post<EarnedValue>(`/api/projects/${projectId}/progress/preview`, request);
  }

  record(projectId: string, request: RecordProgressRequest): Observable<RecordProgressResult> {
    return this.http.post<RecordProgressResult>(`/api/projects/${projectId}/progress`, request);
  }
}

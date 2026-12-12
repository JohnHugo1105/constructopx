import { HttpEventType } from '@angular/common/http';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DocumentsApi } from './documents-api';
import { documentItem, documentOf } from './documents.fixtures';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(DocumentsApi), backend: TestBed.inject(HttpTestingController) };
}

const file = () => new File(['plan'], 'plan.pdf', { type: 'application/pdf' });
const details = { title: 'Ground floor plan', description: null, category: 'Drawing' as const, validUntil: null, note: null };

describe('DocumentsApi uploads', () => {
  it('reports how much of a file has been sent while it goes, and then answers with the document', () => {
    const { api, backend } = setup();
    const percentages: number[] = [];
    const answers: unknown[] = [];

    api.createFile('p1', { ...details, file: file() }, 'req-1', (percent) => percentages.push(percent)).subscribe((saved) => answers.push(saved));
    const request = backend.expectOne('/api/projects/p1/documents');
    request.event({ type: HttpEventType.UploadProgress, loaded: 250, total: 1000 });
    request.event({ type: HttpEventType.UploadProgress, loaded: 1000, total: 1000 });
    const saved = documentOf(documentItem());
    request.flush(saved);

    expect(percentages).toEqual([25, 100]);
    expect(answers).toEqual([saved]);
    expect(request.request.body).toBeInstanceOf(FormData);
    expect((request.request.body as FormData).get('clientRequestId')).toBe('req-1');
  });

  it('does not report progress it cannot measure', () => {
    const { api, backend } = setup();
    const percentages: number[] = [];

    api.createFile('p1', { ...details, file: file() }, 'req-1', (percent) => percentages.push(percent)).subscribe();
    const request = backend.expectOne('/api/projects/p1/documents');
    request.event({ type: HttpEventType.UploadProgress, loaded: 250 });
    request.flush(documentOf(documentItem()));

    expect(percentages).toEqual([]);
  });

  it('uploads a new version of a file with its progress too', () => {
    const { api, backend } = setup();
    const percentages: number[] = [];

    api
      .addVersion('d1', { file: file(), url: null, note: null, validUntil: null }, 3, (percent) => percentages.push(percent))
      .subscribe();
    const request = backend.expectOne('/api/documents/d1/versions');
    request.event({ type: HttpEventType.UploadProgress, loaded: 1, total: 2 });
    request.flush(documentOf(documentItem()));

    expect(percentages).toEqual([50]);
    expect((request.request.body as FormData).get('version')).toBe('3');
  });

  it('sends a link without any progress, as plain JSON', () => {
    const { api, backend } = setup();

    api.addVersion('d1', { file: null, url: 'https://files.example.com/p', note: null, validUntil: null }, 1).subscribe();
    const request = backend.expectOne('/api/documents/d1/versions');
    request.flush(documentOf(documentItem()));

    expect(request.request.body).toEqual(expect.objectContaining({ url: 'https://files.example.com/p', version: 1 }));
  });
});

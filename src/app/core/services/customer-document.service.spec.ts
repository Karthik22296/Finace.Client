import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '../../../api/api-configuration';
import { CustomerDocumentService } from './customer-document.service';

describe('CustomerDocumentService', () => {
  let service: CustomerDocumentService;
  let http: HttpTestingController;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } }
      ]
    });
    service = TestBed.inject(CustomerDocumentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets documents for a customer', () => {
    const expected = [{ id: 1, customerId: 8, documentType: 'ID', documentPath: '/id', originalFileName: 'id.png', uploadedAt: '2026-01-01' }];
    service.getDocuments(8).subscribe(result => expect(result).toEqual(expected));
    const request = http.expectOne(`${rootUrl}/api/customers/8/documents`);
    expect(request.request.method).toBe('GET');
    request.flush(expected);
  });

  it('uploads a document with its file and type', () => {
    const file = new File(['image'], 'identity.png', { type: 'image/png' });
    service.uploadDocument(3, file, 'ID_PROOF').subscribe();
    const request = http.expectOne(`${rootUrl}/api/customers/3/documents`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.get('file')).toBe(file);
    expect(request.request.body.get('documentType')).toBe('ID_PROOF');
    request.flush({ id: 1 });
  });

  it('downloads a document as a blob', () => {
    const expected = new Blob(['content']);
    service.getDocumentFile(4, 9).subscribe(result => expect(result).toBe(expected));
    const request = http.expectOne(`${rootUrl}/api/customers/4/documents/9/file`);
    expect(request.request.responseType).toBe('blob');
    request.flush(expected);
  });

  it('deletes a document', () => {
    service.deleteDocument(4, 9).subscribe();
    const request = http.expectOne(`${rootUrl}/api/customers/4/documents/9`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null);
  });
});

import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CORRELATION_ID_HEADER, correlationIdInterceptor } from './correlation-id.interceptor';

describe('correlationIdInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([correlationIdInterceptor])),
        provideHttpClientTesting()
      ]
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controller.verify());

  it('attaches X-Correlation-Id when missing and preserves existing header', () => {
    http.get('/api/test-1').subscribe();
    const req1 = controller.expectOne('/api/test-1');
    expect(req1.request.headers.get(CORRELATION_ID_HEADER)).toBeTruthy();
    req1.flush({});

    http.get('/api/test-2', { headers: { [CORRELATION_ID_HEADER]: 'custom-id-123' } }).subscribe();
    const req2 = controller.expectOne('/api/test-2');
    expect(req2.request.headers.get(CORRELATION_ID_HEADER)).toBe('custom-id-123');
    req2.flush({});
  });

  it('falls back to crypto.getRandomValues when randomUUID is unavailable', () => {
    const orig = (crypto as unknown as { randomUUID?: () => string }).randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      http.get('/api/test-fallback').subscribe();
      const req = controller.expectOne('/api/test-fallback');
      expect(req.request.headers.get(CORRELATION_ID_HEADER)).toMatch(/^[0-9a-f]{32}$/);
      req.flush({});
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: orig, configurable: true });
    }
  });
});

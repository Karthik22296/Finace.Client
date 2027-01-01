import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiConfiguration } from '../../../api/api-configuration';
import { DEFAULT_SERVICE_FLAGS, FeatureFlagsService, ServiceFlagsDto } from './feature-flags.service';

describe('FeatureFlagsService', () => {
  const rootUrl = 'https://api.example.test';
  let service: FeatureFlagsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } }
      ]
    });
    service = TestBed.inject(FeatureFlagsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads service flags and updates computed signals', () => {
    const payload: ServiceFlagsDto = {
      enableReceipts: false,
      enableSmsNotifications: true,
      enableWhatsAppNotifications: true,
      enableEmailPasswordReset: true,
      enableRouteCover: false,
      enableEodHandover: false,
      enableOfflineMode: true
    };

    service.loadFlags().subscribe(res => expect(res).toEqual(payload));
    const req = http.expectOne(`${rootUrl}/api/config/services`);
    expect(req.request.method).toBe('GET');
    req.flush(payload);

    expect(service.loaded()).toBeTrue();
    expect(service.enableReceipts()).toBeFalse();
    expect(service.enableSmsNotifications()).toBeTrue();
    expect(service.enableWhatsAppNotifications()).toBeTrue();
    expect(service.enableEmailPasswordReset()).toBeTrue();
    expect(service.enableRouteCover()).toBeFalse();
    expect(service.enableEodHandover()).toBeFalse();
    expect(service.enableOfflineMode()).toBeTrue();
  });

  it('falls back to safe defaults when endpoint returns 404', () => {
    service.loadFlags().subscribe(res => expect(res).toEqual(DEFAULT_SERVICE_FLAGS));
    http.expectOne(`${rootUrl}/api/config/services`).flush('Not found', { status: 404, statusText: 'Not Found' });

    expect(service.loaded()).toBeTrue();
    expect(service.enableReceipts()).toBeTrue();
    expect(service.enableRouteCover()).toBeTrue();
    expect(service.enableEodHandover()).toBeTrue();
    expect(service.enableSmsNotifications()).toBeFalse();
  });

  it('updates service flags via PUT and stores returned state', () => {
    const updated: ServiceFlagsDto = {
      ...DEFAULT_SERVICE_FLAGS,
      enableEmailPasswordReset: true
    };

    service.updateFlags(updated).subscribe(res => expect(res.enableEmailPasswordReset).toBeTrue());
    const req = http.expectOne(`${rootUrl}/api/config/services`);
    expect(req.request.method).toBe('PUT');
    req.flush(updated);

    expect(service.enableEmailPasswordReset()).toBeTrue();
  });
});

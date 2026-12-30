import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { CompanyConfigService, CompanySettingsDto } from '../../../core/services/company-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { LicenseResponseDto, LicenseSettingsComponent } from './license-settings.component';

function jsonBlob(payload: unknown): Blob {
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 10));
}

describe('LicenseSettingsComponent', () => {
  const rootUrl = 'https://api.example.test';
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let settingsSignal: ReturnType<typeof signal<CompanySettingsDto | null>>;
  let component: LicenseSettingsComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<LicenseSettingsComponent>>;

  const activeLicense: LicenseResponseDto = {
    licenseId: 1,
    instituteName: '100-Day Daily Finance',
    licenseKey: 'DEV-2027',
    startDate: '2026-01-01T00:00:00Z',
    expiryDate: '2027-12-31T23:59:59Z',
    status: 'Active',
    maxUsers: 50,
    maxBranches: 10,
    daysRemaining: 365,
    isExpired: false,
    isExpiringSoon: false
  };

  beforeEach(async () => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    settingsSignal = signal<CompanySettingsDto | null>({ companyName: 'Sri Finance' } as CompanySettingsDto);

    await TestBed.configureTestingModule({
      imports: [LicenseSettingsComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: CompanyConfigService, useValue: { settings: settingsSignal } },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LicenseSettingsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  it('loads the active license and derives status labels accurately', async () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/license`).flush(jsonBlob(activeLicense));
    await flushAsync();

    expect(component.loading()).toBeFalse();
    expect(component.license()?.licenseKey).toBe('DEV-2027');
    expect(component.statusLabel()).toBe('Active');
    expect(component.statusPillClass()).toContain('status-pill--green');
    expect(component.activateForm.controls.instituteName.value).toBe('100-Day Daily Finance');

    component.license.set({ ...activeLicense, isExpiringSoon: true, daysRemaining: 12 });
    expect(component.statusLabel()).toBe('Expiring Soon');
    expect(component.statusPillClass()).toContain('status-pill--yellow');

    component.license.set({ ...activeLicense, isExpired: true, daysRemaining: -3 });
    expect(component.statusLabel()).toBe('Expired');
    expect(component.statusPillClass()).toContain('status-pill--red');

    component.license.set({ ...activeLicense, status: 'Suspended', isExpired: false });
    expect(component.statusLabel()).toBe('Suspended');
    expect(component.statusPillClass()).toContain('status-pill--neutral');
  });

  it('treats 404 from /api/license as not configured rather than an error', async () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/license`).flush(jsonBlob({ message: 'No license configured.' }), {
      status: 404,
      statusText: 'Not Found'
    });
    await flushAsync();

    expect(component.license()).toBeNull();
    expect(component.loadError()).toBeNull();
    expect(component.statusLabel()).toBe('Not Configured');
    expect(component.activateForm.controls.instituteName.value).toBe('Sri Finance');
  });

  it('sets loadError when /api/license returns a non-404 error', async () => {
    component.loadLicense();
    http.expectOne(`${rootUrl}/api/license`).flush(jsonBlob({ message: 'Database unavailable' }), {
      status: 500,
      statusText: 'Server Error'
    });
    await flushAsync();

    expect(component.loading()).toBeFalse();
    expect(component.loadError()).toBe('Database unavailable');
  });

  it('validates and activates a new license', async () => {
    component.activateForm.patchValue({
      instituteName: 'Sri Finance',
      licenseKey: '',
      startDate: '2026-12-30',
      expiryDate: '2027-12-30'
    });
    component.activateLicense();
    expect(toast.error).toHaveBeenCalledWith('Please fill in all required license details.');

    component.activateForm.patchValue({
      licenseKey: 'KEY-2028',
      startDate: '2027-12-30',
      expiryDate: '2026-12-30'
    });
    component.activateLicense();
    expect(toast.error).toHaveBeenCalledWith('Expiry date must be on or after the start date.');

    component.activateForm.patchValue({
      startDate: new Date(2026, 11, 30),
      expiryDate: new Date(2027, 11, 30),
      maxUsers: 25,
      maxBranches: 5
    });
    component.activateLicense();

    const req = http.expectOne(`${rootUrl}/api/license/activate`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      instituteName: 'Sri Finance',
      licenseKey: 'KEY-2028',
      startDate: '2026-12-30T00:00:00.000Z',
      expiryDate: '2027-12-30T23:59:59.000Z',
      maxUsers: 25,
      maxBranches: 5
    });
    req.flush(jsonBlob({ ...activeLicense, licenseKey: 'KEY-2028' }));
    await flushAsync();

    expect(component.license()?.licenseKey).toBe('KEY-2028');
    expect(component.activateForm.controls.licenseKey.value).toBe('');
    expect(toast.success).toHaveBeenCalledWith('License activated successfully.');
  });

  it('validates and renews an existing license', async () => {
    component.renewForm.patchValue({ newLicenseKey: '' });
    component.renewLicense();
    expect(toast.error).toHaveBeenCalledWith('Please enter a new license key and expiry date.');

    component.renewForm.patchValue({
      newLicenseKey: 'RENEW-2029',
      newExpiryDate: '2029-12-31'
    });
    component.renewLicense();

    const req = http.expectOne(`${rootUrl}/api/license/renew`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      newLicenseKey: 'RENEW-2029',
      newExpiryDate: '2029-12-31T23:59:59.000Z'
    });
    req.flush(jsonBlob({ ...activeLicense, licenseKey: 'RENEW-2029' }));
    await flushAsync();

    expect(component.license()?.licenseKey).toBe('RENEW-2029');
    expect(component.renewForm.controls.newLicenseKey.value).toBe('');
    expect(toast.success).toHaveBeenCalledWith('License renewed successfully.');
  });
});

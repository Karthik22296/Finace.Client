import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { ActiveConfigResponse, CompanyConfigService } from './company-config.service';

const mockConfig: ActiveConfigResponse = {
  settings: {
    companySettingsId: 1,
    companyName: '100-Day Daily Finance',
    currencyCode: 'INR',
    timeZoneId: 'Asia/Kolkata',
    dayCutoffTime: '00:00',
    defaultLanguage: 'en',
    enabledLanguages: ['en', 'ta'],
    defaultTenureDays: 100,
    allowUpfrontDeduction: true,
    allowAddOnInterest: true,
    defaultInterestMode: 'UpfrontDeduction',
    defaultInterestRate: 5,
    minInterestRate: 0,
    maxInterestRate: 100,
    allowPerLoanOverride: true,
    processingFeeEnabled: false,
    processingFeeType: 'Fixed',
    processingFeeValue: 0,
    processingFeeDeductUpfront: true,
    maxActiveLoansPerCustomer: 2,
    allowEarlySettlementDiscount: false,
    collectionScheduleMode: 'AllDays',
    greenMaxDays: 100,
    yellowMaxDays: 150,
    latePenaltyEnabled: false,
    latePenaltyRatePercent: 0,
    enabledPaymentModes: ['Cash'],
    allowPartialPayments: true,
    allowLumpSumPayments: true,
    allowMissedVisits: true,
    allowMultipleCollectionsPerDay: false,
    allowOverpayment: false,
    approvalFlowMode: 'TwoStep',
    backdatedEntryPolicy: 'ManagerAndAbove',
    agentMaxBackdateDays: 0,
    requireEodCashHandover: true,
    routeAssignmentMode: 'FixedPerAgent',
    allowRouteCover: true,
    updatedBy: 'system',
    updatedAtUtc: '2026-12-29T00:00:00Z'
  },
  customerFields: [
    {
      customerFieldConfigId: 1,
      fieldKey: 'fullName',
      displayLabelEn: 'Full Name',
      displayLabelTa: 'முழு பெயர்',
      isVisible: true,
      isRequired: true,
      displayOrder: 1
    },
    {
      customerFieldConfigId: 2,
      fieldKey: 'shopAddress',
      displayLabelEn: 'Shop Address',
      displayLabelTa: 'கடை முகவரி',
      isVisible: true,
      isRequired: false,
      displayOrder: 2
    }
  ],
  holidays: [],
  currentBusinessDate: '2026-12-29'
};

describe('CompanyConfigService', () => {
  let service: CompanyConfigService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(CompanyConfigService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads active config and exposes field helpers', () => {
    service.loadActiveConfig().subscribe();

    const req = http.expectOne(`${environment.apiUrl}/api/config/active`);
    expect(req.request.method).toBe('GET');
    req.flush(mockConfig);

    expect(service.settings()?.defaultInterestRate).toBe(5);
    expect(service.enabledPaymentModes()).toEqual(['Cash']);
    expect(service.isFieldRequired('fullName')).toBeTrue();
    expect(service.isFieldRequired('shopAddress')).toBeFalse();
    expect(service.getFieldLabel('fullName', 'ta')).toBe('முழு பெயர்');
  });

  it('records error state when active config load fails', () => {
    service.loadActiveConfig().subscribe({ error: () => undefined });

    const req = http.expectOne(`${environment.apiUrl}/api/config/active`);
    req.flush({ message: 'Unavailable' }, { status: 500, statusText: 'Server Error' });

    expect(service.error()).toBe('Unavailable');
    expect(service.loading()).toBeFalse();
  });

  it('uses fallback error message and field helper defaults when config is absent', () => {
    service.loadActiveConfig().subscribe({ error: () => undefined });

    const req = http.expectOne(`${environment.apiUrl}/api/config/active`);
    req.flush({}, { status: 503, statusText: 'Service Unavailable' });

    expect(service.error()).toBe('Failed to load company configuration.');
    expect(service.isFieldVisible('unknownField')).toBeTrue();
    expect(service.isFieldRequired('unknownField')).toBeFalse();
    expect(service.getFieldLabel('unknownField', 'en')).toBe('unknownField');
    expect(service.currentBusinessDate()).toBe('');
  });

  it('updates settings and customer fields in activeConfig signal and handles update errors', () => {
    service.loadActiveConfig().subscribe();
    http.expectOne(`${environment.apiUrl}/api/config/active`).flush(mockConfig);

    expect(service.isFieldVisible('fullName')).toBeTrue();
    expect(service.getFieldLabel('fullName')).toBe('Full Name');
    expect(service.currentBusinessDate()).toBe('2026-12-29');

    const updatedSettings = { ...mockConfig.settings, companyName: 'Updated Co' };
    service.updateSettings(updatedSettings).subscribe();
    const settingsReq = http.expectOne(`${environment.apiUrl}/api/config/settings`);
    expect(settingsReq.request.method).toBe('PUT');
    settingsReq.flush(updatedSettings);
    expect(service.settings()?.companyName).toBe('Updated Co');

    const updatedFields = mockConfig.customerFields.map(f =>
      f.fieldKey === 'shopAddress' ? { ...f, isVisible: false } : f
    );
    service.updateCustomerFields(updatedFields).subscribe();
    const fieldsReq = http.expectOne(`${environment.apiUrl}/api/config/customer-fields`);
    expect(fieldsReq.request.method).toBe('PUT');
    fieldsReq.flush(updatedFields);
    expect(service.isFieldVisible('shopAddress')).toBeFalse();

    let settingsErr = false;
    service.updateSettings(updatedSettings).subscribe({ error: () => { settingsErr = true; } });
    http.expectOne(`${environment.apiUrl}/api/config/settings`).flush({}, { status: 500, statusText: 'Error' });
    expect(settingsErr).toBeTrue();

    let fieldsErr = false;
    service.updateCustomerFields(updatedFields).subscribe({ error: () => { fieldsErr = true; } });
    http.expectOne(`${environment.apiUrl}/api/config/customer-fields`).flush({}, { status: 500, statusText: 'Error' });
    expect(fieldsErr).toBeTrue();
  });
});

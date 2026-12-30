import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ApiConfiguration } from '../../../api/api-configuration';
import { ActiveConfigResponse, CompanyConfigService } from '../../core/services/company-config.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthService } from '../../core/services/auth.service';
import { SetupComponent } from './setup.component';

const mockConfig: ActiveConfigResponse = {
  settings: {
    companySettingsId: 1,
    companyName: 'Test Finance',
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

describe('SetupComponent', () => {
  let fixture: ComponentFixture<SetupComponent>;
  let component: SetupComponent;
  let configSpy: jasmine.SpyObj<CompanyConfigService>;
  let authSpy: jasmine.SpyObj<AuthService>;
  let toastSpy: jasmine.SpyObj<ToastService>;

  beforeEach(async () => {
    authSpy = jasmine.createSpyObj<AuthService>('AuthService', ['hasAnyRole']);
    authSpy.hasAnyRole.and.returnValue(true);
    configSpy = jasmine.createSpyObj<CompanyConfigService>(
      'CompanyConfigService',
      ['loadActiveConfig', 'updateSettings', 'updateCustomerFields'],
      {
        loading: signal(false),
        error: signal<string | null>(null),
        settings: signal(mockConfig.settings),
        activeConfig: signal(mockConfig)
      }
    );
    configSpy.loadActiveConfig.and.returnValue(of(mockConfig));
    configSpy.updateSettings.and.returnValue(of(mockConfig.settings));
    configSpy.updateCustomerFields.and.returnValue(of(mockConfig.customerFields));

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);

    await TestBed.configureTestingModule({
      imports: [SetupComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl: 'https://api.example.test' } },
        { provide: CompanyConfigService, useValue: configSpy },
        { provide: AuthService, useValue: authSpy },
        { provide: ToastService, useValue: toastSpy }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SetupComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads configuration into the reactive form and keeps core fields locked', () => {
    expect(component.hasLoadedConfig()).toBeTrue();
    expect(component.settingsForm.controls.defaultInterestRate.value).toBe(5);
    expect(component.settingsForm.controls.maxActiveLoansPerCustomer.value).toBe(2);
    expect(component.isCoreField('fullName')).toBeTrue();
    expect(component.isCoreField('shopAddress')).toBeFalse();
  });

  it('toggles non-core customer field required state immutably', () => {
    component.toggleFieldFlag('shopAddress', 'isRequired', true);
    const updated = component.editableFields().find(f => f.fieldKey === 'shopAddress');
    expect(updated?.isRequired).toBeTrue();
    expect(updated?.isVisible).toBeTrue();
  });

  it('saves updated settings and reports success', () => {
    component.saveSettings();
    expect(configSpy.updateSettings).toHaveBeenCalled();
    expect(toastSpy.success).toHaveBeenCalled();
  });

  it('shows invalid field names in an error toast when saving an invalid form', () => {
    component.settingsForm.controls.companyName.setValue('');
    component.settingsForm.controls.defaultTenureDays.setValue(0);

    component.saveSettings();

    expect(configSpy.updateSettings).not.toHaveBeenCalled();
    expect(toastSpy.error).toHaveBeenCalledWith('Please fix invalid fields: Company Name, Default Tenure (Days)');
  });

  it('handles settings save errors cleanly', () => {
    configSpy.updateSettings.and.returnValue(throwError(() => ({ error: { message: 'Save failed' } })));
    component.saveSettings();
    expect(toastSpy.error).toHaveBeenCalledWith('Save failed');
  });

  it('shows a toast when loading configuration fails', () => {
    configSpy.loadActiveConfig.and.returnValue(throwError(() => new Error('offline')));
    component.loadConfig();
    expect(toastSpy.error).toHaveBeenCalledWith('Unable to load company configuration.');
  });

  it('toggles payment modes while keeping at least Cash enabled', () => {
    expect(component.isPaymentModeEnabled('Cash')).toBeTrue();
    expect(component.isPaymentModeEnabled('UPI')).toBeFalse();

    component.togglePaymentMode('UPI', true);
    expect(component.isPaymentModeEnabled('UPI')).toBeTrue();

    component.togglePaymentMode('Cash', false);
    expect(component.settingsForm.controls.enabledPaymentModes.value).toEqual(['UPI']);

    component.togglePaymentMode('UPI', false);
    expect(component.settingsForm.controls.enabledPaymentModes.value).toEqual(['Cash']);
  });

  it('guards core fields and updates visibility and bilingual labels immutably', () => {
    component.toggleFieldFlag('fullName', 'isVisible', false);
    expect(component.editableFields().find(f => f.fieldKey === 'fullName')?.isVisible).toBeTrue();

    component.toggleFieldFlag('shopAddress', 'isRequired', true);
    component.toggleFieldFlag('shopAddress', 'isVisible', false);
    const hidden = component.editableFields().find(f => f.fieldKey === 'shopAddress');
    expect(hidden?.isVisible).toBeFalse();
    expect(hidden?.isRequired).toBeFalse();

    component.onFieldLabelInput('shopAddress', 'en', { target: { value: 'Business Address' } } as unknown as Event);
    component.onFieldLabelInput('shopAddress', 'ta', { target: { value: 'வணிக முகவரி' } } as unknown as Event);
    const renamed = component.editableFields().find(f => f.fieldKey === 'shopAddress');
    expect(renamed?.displayLabelEn).toBe('Business Address');
    expect(renamed?.displayLabelTa).toBe('வணிக முகவரி');
  });

  it('saves customer fields and handles errors', () => {
    component.saveCustomerFields();
    expect(configSpy.updateCustomerFields).toHaveBeenCalled();
    expect(toastSpy.success).toHaveBeenCalledWith('Customer onboarding field configuration saved.');

    configSpy.updateCustomerFields.and.returnValue(throwError(() => ({})));
    component.saveCustomerFields();
    expect(toastSpy.error).toHaveBeenCalledWith('Failed to save field configuration.');
  });

  it('exposes isSuperAdmin based on AuthService role check', () => {
    expect(component.isSuperAdmin()).toBeTrue();
    authSpy.hasAnyRole.and.returnValue(false);
    const ownerFixture = TestBed.createComponent(SetupComponent);
    expect(ownerFixture.componentInstance.isSuperAdmin()).toBeFalse();
  });
});

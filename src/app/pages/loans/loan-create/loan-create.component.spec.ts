import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { signal } from '@angular/core';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { ToastService } from '../../../core/services/toast.service';
import { Customer } from '../../../../api/models/customer';
import { CompanyConfigService, CompanySettingsDto } from '../../../core/services/company-config.service';
import { LoanCreateComponent } from './loan-create.component';

async function waitForLoanCreate(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error('Loan creation state did not settle.');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

const mockSettings: CompanySettingsDto = {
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
  minInterestRate: 2,
  maxInterestRate: 25,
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
};

describe('LoanCreateComponent', () => {
  let fixture: ComponentFixture<LoanCreateComponent>;
  let component: LoanCreateComponent;
  let http: HttpTestingController;
  let router: Router;
  let location: jasmine.SpyObj<Location>;
  let toast: jasmine.SpyObj<ToastService>;
  const rootUrl = 'https://api.example.test';

  const activeCustomers: Customer[] = [
    { customerId: 42, fullName: 'Asha Kumar', isActive: true } as Customer,
    { customerId: 43, fullName: 'Bala Ravi', isActive: true } as Customer
  ];

  beforeEach(() => {
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    const companyConfigSpy = jasmine.createSpyObj<CompanyConfigService>(
      'CompanyConfigService',
      ['loadActiveConfig'],
      { settings: signal(mockSettings) }
    );
    companyConfigSpy.loadActiveConfig.and.returnValue(of({
      settings: mockSettings,
      customerFields: [],
      holidays: [],
      currentBusinessDate: '2026-12-29'
    }));

    TestBed.configureTestingModule({
      imports: [LoanCreateComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: CompanyConfigService, useValue: companyConfigSpy },
        { provide: ToastService, useValue: toast },
        { provide: Location, useValue: location }
      ]
    });
    TestBed.overrideComponent(LoanCreateComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture = TestBed.createComponent(LoanCreateComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  async function initialize(data: { customerId?: number } | null = null, records: Customer[] = activeCustomers): Promise<void> {
    (component as any).data = data;
    fixture.detectChanges();
    const request = http.expectOne(req =>
      req.url === `${rootUrl}/api/customers` && req.params.get('isActive') === 'true'
    );
    request.flush(new Blob([JSON.stringify(records)]));
    await waitForLoanCreate(() => component.customers.length === records.length);
  }

  it('initializes loan defaults and interest rate validators from CompanySettings', async () => {
    await initialize();

    expect(component.loanForm.controls.interestMode.value).toBe('UpfrontDeduction');
    expect(component.loanForm.controls.interestRate.value).toBe(5);
    expect(component.loanForm.controls.tenureDays.value).toBe(100);
    expect(component.disbursedAmount).toBe(9500);
    expect(component.interestAmount).toBe(500);
    expect(component.totalPayable).toBe(10000);
    expect(component.dailyDueAmount).toBe(100);
    expect(component.expectedEndDate).toBeTruthy();

    component.loanForm.controls.interestRate.setValue(1);
    expect(component.loanForm.controls.interestRate.hasError('min')).toBeTrue();

    component.loanForm.controls.interestRate.setValue(30);
    expect(component.loanForm.controls.interestRate.hasError('max')).toBeTrue();
  });

  it('recalculates preview accurately when switching to AddOn interest mode', async () => {
    await initialize();
    component.loanForm.patchValue({ loanAmount: 10000, interestMode: 'AddOn', interestRate: 10, tenureDays: 100 });

    expect(component.disbursedAmount).toBe(10000);
    expect(component.interestAmount).toBe(1000);
    expect(component.totalPayable).toBe(11000);
    expect(component.dailyDueAmount).toBe(110);
  });

  it('shows an error toast when loading active customers fails', () => {
    spyOn(console, 'error');
    fixture.detectChanges();
    http.expectOne(req => req.url === `${rootUrl}/api/customers`).flush(
      new Blob(['failed']),
      { status: 500, statusText: 'Server Error' }
    );
    expect(toast.error).toHaveBeenCalledWith('Unable to load active customers.');
  });

  it('filters customers by name, ID, and mobile and handles quick amounts', async () => {
    await initialize(null, [
      { customerId: 42, fullName: 'Asha Kumar', mobileNumber: '9876543210', isActive: true } as Customer,
      { customerId: 43, fullName: 'Bala Ravi', mobileNumber: '9000011111', isActive: true } as Customer
    ]);

    component.filterCustomers('asha');
    expect(component.filteredCustomers.length).toBe(1);
    expect(component.filteredCustomers[0].customerId).toBe(42);

    component.filterCustomers('90000');
    expect(component.filteredCustomers.length).toBe(1);
    expect(component.filteredCustomers[0].customerId).toBe(43);

    component.selectCustomer(component.filteredCustomers[0]);
    expect(component.selectedCustomer?.customerId).toBe(43);
    expect(component.loanForm.controls.customerId.value).toBe(43);

    component.selectQuickAmount(15000);
    expect(component.loanForm.controls.loanAmount.value).toBe(15000);
    expect(component.totalPayable).toBe(15000);
    expect(component.dailyDueAmount).toBe(150);

    component.clearCustomer();
    expect(component.selectedCustomer).toBeNull();
    expect(component.loanForm.controls.customerId.value).toBeNull();
    expect(component.getInitials('Asha Kumar')).toBe('AK');
    expect(component.getInitials('Karthik')).toBe('KA');
    expect(component.getInitials('')).toBe('CU');

    // displayCustomer & non-string autocomplete valueChanges guard
    expect(component.displayCustomer(null)).toBe('');
    expect(component.displayCustomer('typed')).toBe('typed');
    expect(component.displayCustomer(component.customers[0])).toBe('Asha Kumar');

    component.onCustomerSelected({ option: { value: component.customers[0] } } as never);
    expect(component.selectedCustomer?.customerId).toBe(42);
    expect(() => component.customerSearchControl.setValue(component.customers[0])).not.toThrow();
    expect(component.selectedCustomer?.customerId).toBe(42);

    // Editing search text clears selection
    component.customerSearchControl.setValue('other');
    expect(component.selectedCustomer).toBeNull();
    expect(component.loanForm.controls.customerId.value).toBeNull();

    // Zero total payable resets split cleanly
    component.loanForm.controls.loanAmount.setValue(0);
    expect(component.principalSharePct).toBe(100);
    expect(component.interestSharePct).toBe(0);
  });

  it('preselects customer object when dialog data provides customerId', async () => {
    await initialize({ customerId: 42 });
    expect(component.selectedCustomer?.customerId).toBe(42);
    expect(component.customerSearchControl.value).toBe('Asha Kumar');
  });

  it('submits interest mode, rate, and tenure snapshot fields to ApiConfiguration.rootUrl', async () => {
    await initialize({ customerId: 42 });
    component.loanForm.patchValue({
      loanNumber: 'LN-2042',
      loanAmount: 10000,
      interestMode: 'AddOn',
      interestRate: 10,
      tenureDays: 100,
      startDate: new Date(2026, 11, 28)
    });

    component.onSubmit();

    const req = http.expectOne(`${rootUrl}/api/loans`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.startDate).toBe('2026-12-28T00:00:00Z');
    expect(req.request.body.interestMode).toBe('AddOn');
    expect(req.request.body.interestRate).toBe(10);
    expect(req.request.body.tenureDays).toBe(100);
    req.flush({ loanId: 99 });

    expect(toast.success).toHaveBeenCalledWith('Loan created successfully');
    expect(router.navigate).toHaveBeenCalledWith(['/loans']);
  });

  it('surfaces backend business-rule error messages on failure', async () => {
    await initialize({ customerId: 42 });
    spyOn(console, 'error');
    component.onSubmit();

    http.expectOne(`${rootUrl}/api/loans`).flush(
      { message: 'Maximum allowed is 2.' },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(toast.error).toHaveBeenCalledWith('Maximum allowed is 2.');
    expect(component.isLoading).toBeFalse();
  });
});

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { ToastService } from '../../../core/services/toast.service';
import { CompanyConfigService, CompanySettingsDto } from '../../../core/services/company-config.service';
import { CollectionCreateComponent, CollectionLoanData } from './collection-create.component';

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
};

describe('CollectionCreateComponent', () => {
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<CollectionCreateComponent>>;
  let loan: CollectionLoanData;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    loan = { loanId: 5, loanNumber: 'LN-005', customerId: 12, balanceAmount: 500, dailyDueAmount: 50, daysElapsed: 110, tenureDays: 100 };
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    dialogRef = jasmine.createSpyObj<MatDialogRef<CollectionCreateComponent>>('MatDialogRef', ['close']);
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
      imports: [CollectionCreateComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: CompanyConfigService, useValue: companyConfigSpy },
        { provide: ToastService, useValue: toast },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: loan }
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('clamps the initial amount to the outstanding balance, filters payment modes, and shows aging/policy metadata', () => {
    loan.balanceAmount = 30;
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.outstandingBalance).toBe(30);
    expect(component.collectionForm.controls.amountPaid.value).toBe(30);
    expect(component.paymentModeOptions).toEqual([{ value: 'Cash', label: 'Cash' }]);
    expect(component.agingStatus?.label).toBe('Yellow');
    expect(component.dayProgressLabel).toBe('Day 110 / 100');
    expect(component.paymentPolicyNote).toContain('Partial payments allowed');
  });

  it('submits a valid Cash payment to ApiConfiguration.rootUrl', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    component.collectionForm.patchValue({ amountPaid: 75, paymentMode: 'Cash', remarks: 'Paid in cash' });

    component.onSubmit();

    const req = http.expectOne(`${rootUrl}/api/collections`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.paymentMode).toBe('Cash');
    expect(req.request.body.entryType).toBe('Payment');
    expect(req.request.body.amountPaid).toBe(75);
    req.flush({});

    expect(toast.success).toHaveBeenCalledWith('Collection recorded successfully');
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('requires a reason (<= 300 chars) for MissedVisit entries and submits amountPaid as 0', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.collectionForm.controls.entryType.setValue('MissedVisit');
    expect(component.collectionForm.invalid).toBeTrue();

    component.collectionForm.controls.missedVisitReason.setValue('x'.repeat(301));
    expect(component.collectionForm.controls.missedVisitReason.hasError('maxlength')).toBeTrue();

    component.collectionForm.controls.missedVisitReason.setValue('Shop closed');
    expect(component.collectionForm.valid).toBeTrue();

    component.onSubmit();

    const req = http.expectOne(`${rootUrl}/api/collections`);
    expect(req.request.body.entryType).toBe('MissedVisit');
    expect(req.request.body.amountPaid).toBe(0);
    expect(req.request.body.missedVisitReason).toBe('Shop closed');
    req.flush({});

    expect(toast.success).toHaveBeenCalledWith('Missed visit recorded successfully');
  });

  it('displays server-side rule error message when rejected', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    spyOn(console, 'error');
    component.collectionForm.patchValue({ amountPaid: 75, paymentMode: 'Cash' });

    component.onSubmit();
    http.expectOne(`${rootUrl}/api/collections`).flush(
      { error: 'A collection entry already exists for this loan today.' },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(toast.error).toHaveBeenCalledWith('A collection entry already exists for this loan today.');
    expect(component.isLoading).toBeFalse();
  });

  it('covers aging status branches, customer name fallback, zero-balance guard, and switching back to Payment', () => {
    loan.customerName = 'Flat Name';
    loan.isClosed = true;
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.customerDisplayName).toBe('Flat Name');
    expect(component.agingStatus?.label).toBe('Closed');

    loan.isClosed = false;
    loan.status = 'red' as never;
    expect(component.agingStatus?.label).toBe('Red');

    loan.status = 'overdue' as never;
    expect(component.agingStatus?.label).toBe('Yellow');

    loan.status = 'green' as never;
    loan.daysElapsed = 160;
    loan.tenureDays = 100;
    expect(component.agingStatus?.label).toBe('Red');

    loan.daysElapsed = 40;
    expect(component.agingStatus?.label).toBe('Green');

    loan.daysElapsed = undefined;
    loan.tenureDays = undefined;
    expect(component.agingStatus?.label).toBe('Green');
    expect(component.dayProgressLabel).toBeNull();

    loan.status = undefined;
    expect(component.agingStatus).toBeNull();

    component.collectionForm.controls.entryType.setValue('MissedVisit');
    component.collectionForm.controls.entryType.setValue('Payment');
    expect(component.collectionForm.controls.amountPaid.value).toBe(50);

    loan.balanceAmount = 0;
    const zeroFixture = TestBed.createComponent(CollectionCreateComponent);
    const zeroComponent = zeroFixture.componentInstance;
    zeroFixture.detectChanges();
    zeroComponent.onSubmit();
    expect(toast.error).toHaveBeenCalledWith('This loan has no outstanding balance.');
    http.expectNone(`${rootUrl}/api/collections`);
  });

  it('loads company config on init when settings signal is initially null', () => {
    const configSpy = TestBed.inject(CompanyConfigService) as jasmine.SpyObj<CompanyConfigService>;
    (configSpy as unknown as { settings: ReturnType<typeof signal<CompanySettingsDto | null>> }).settings.set(null);
    configSpy.loadActiveConfig.and.returnValue(of({
      settings: { ...mockSettings, enabledPaymentModes: ['UPI'], allowOverpayment: true },
      customerFields: [],
      holidays: [],
      currentBusinessDate: '2026-12-29'
    }));

    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(configSpy.loadActiveConfig).toHaveBeenCalledTimes(1);
    expect(component.paymentModeOptions).toEqual([{ value: 'UPI', label: 'UPI' }]);
    expect(component.collectionForm.controls.paymentMode.value).toBe('UPI');
  });
});

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Subject, of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { ToastService } from '../../../core/services/toast.service';
import { LoanDetailComponent } from './loan-detail.component';
import { EditLoanDialogComponent } from './edit-loan-dialog.component';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for asynchronous component state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('LoanDetailComponent', () => {
  let http: HttpTestingController;
  let dialog: jasmine.SpyObj<MatDialog>;
  let toast: jasmine.SpyObj<ToastService>;
  let params: Subject<ReturnType<typeof convertToParamMap>>;
  let fixture: ReturnType<typeof TestBed.createComponent<LoanDetailComponent>>;
  let component: LoanDetailComponent;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    params = new Subject();
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    TestBed.configureTestingModule({
      imports: [LoanDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable(), snapshot: { paramMap: convertToParamMap({ id: '1' }) } } },
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialog, useValue: dialog },
        { provide: ToastService, useValue: toast }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LoanDetailComponent);
    component = fixture.componentInstance;
    (component as any).dialog = dialog;
  });

  afterEach(() => http.verify());

  it('loads a loan and clears the loading state', async () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '42' }));
    const loan = { loanId: 42, loanNumber: 'LN-042', customerId: 7, loanAmount: 5000, daysElapsed: 20, tenureDays: 100, totalCollected: 1000, totalPayable: 5000 };
    http.expectOne(`${rootUrl}/api/loans/42`).flush(new Blob([JSON.stringify(loan)]));
    await waitFor(() => !component.isLoading);

    expect(component.loan).toEqual(jasmine.objectContaining(loan));
    expect(component.error).toBe('');
    expect(component.isLoading).toBeFalse();
    expect(component.tenureProgressPct).toBe(20);
    expect(component.collectedPct).toBe(20);
    expect(component.agingStatus.label).toBe('Green');
  });

  it('rejects invalid route IDs without making an API request', () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '0' }));

    expect(component.loan).toBeNull();
    expect(component.error).toBe('Invalid loan ID.');
    expect(component.isLoading).toBeFalse();
    http.expectNone(request => request.url.includes('/api/loans/'));
  });

  it('reports an empty loan response', async () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '12' }));
    http.expectOne(`${rootUrl}/api/loans/12`).flush(null);
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(component.loan).toBeNull();
    expect(component.error).toBe('Loan details were not returned by the server.');
    expect(component.isLoading).toBeFalse();
  });

  it('reports server failures and resets loading', () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '12' }));
    http.expectOne(`${rootUrl}/api/loans/12`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.loan).toBeNull();
    expect(component.error).toBe('Unable to load this loan. Please try again.');
    expect(component.isLoading).toBeFalse();
  });

  it('ignores invalid explicit loan IDs when loadLoan is called directly', () => {
    component.loadLoan(0);
    component.loadLoan(-1);
    component.loadLoan(1.5);
    http.expectNone(req => req.url.includes('/api/loans/'));
  });

  it('uses the route snapshot ID when loadLoan is called without an argument', async () => {
    component.loadLoan();
    http.expectOne(`${rootUrl}/api/loans/1`).flush(new Blob([JSON.stringify({ loanId: 1, loanNumber: 'LN-001' })]));
    await waitFor(() => !component.isLoading);
    expect(component.loan?.loanId).toBe(1);
    expect(component.customerDisplayName).toBe('N/A');
  });

  it('falls back to flat customerName when nested customer object is absent', async () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '2' }));
    const loan = { loanId: 2, loanNumber: 'LN-7307', customerId: 5, customerName: 'Mr. leo', loanAmount: 10000 };
    http.expectOne(`${rootUrl}/api/loans/2`).flush(new Blob([JSON.stringify(loan)]));
    await waitFor(() => !component.isLoading);

    expect(component.customerDisplayName).toBe('Mr. leo');
  });

  it('maps aging status accurately for Closed, Yellow and Red loans', () => {
    component.loan = { loanId: 1, loanNumber: 'LN-1', isClosed: true };
    expect(component.agingStatus.label).toBe('Closed');

    component.loan = { loanId: 2, loanNumber: 'LN-2', isClosed: false, status: 1 };
    expect(component.agingStatus.label).toBe('Yellow');

    component.loan = { loanId: 3, loanNumber: 'LN-3', isClosed: false, status: 2 };
    expect(component.agingStatus.label).toBe('Red');

    component.loan = { loanId: 4, loanNumber: 'LN-4', isClosed: false, daysElapsed: 120, tenureDays: 100 };
    expect(component.agingStatus.label).toBe('Yellow');

    component.loan = { loanId: 5, loanNumber: 'LN-5', isClosed: false, daysElapsed: 180, tenureDays: 100 };
    expect(component.agingStatus.label).toBe('Red');
  });

  it('opens CollectionCreateComponent and reloads the loan on close(true)', async () => {
    component.loan = { loanId: 9, loanNumber: 'LN-009', customerId: 3, customerName: 'Mr. leo', isClosed: false };
    component.customerDisplayName = 'Mr. leo';
    const ref = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    ref.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(ref);

    await component.openRecordCollection();

    expect(dialog.open).toHaveBeenCalled();
    http.expectOne(`${rootUrl}/api/loans/9`).flush(new Blob([JSON.stringify({ loanId: 9, loanNumber: 'LN-009', totalCollected: 500 })]));
    await waitFor(() => !component.isLoading);
    expect(component.loan?.totalCollected).toBe(500);
  });

  it('formats payment modes and verification statuses', () => {
    expect(component.paymentModeLabel(0)).toBe('Cash');
    expect(component.paymentModeLabel(1)).toBe('UPI');
    expect(component.paymentModeLabel(2)).toBe('Bank');
    expect(component.paymentModeLabel(3)).toBe('Other');
    expect(component.paymentModeLabel('banktransfer')).toBe('Bank');
    expect(component.paymentModeLabel('cheque')).toBe('Other');
    expect(component.paymentModeLabel(undefined)).toBe('—');
    expect(component.verificationStatusMeta(0).label).toBe('Pending');
    expect(component.verificationStatusMeta(1).label).toBe('Verified');
    expect(component.verificationStatusMeta(2).label).toBe('Approved');
    expect(component.verificationStatusMeta(3).label).toBe('Rejected');
    expect(component.verificationStatusMeta('approved').label).toBe('Approved');
    expect(component.verificationStatusMeta('verified').label).toBe('Verified');
    expect(component.verificationStatusMeta('rejected').label).toBe('Rejected');
  });

  it('derives daysElapsed, tenureDays, and interestModeLabel from dates and mode values', () => {
    component.loan = null;
    expect(component.daysElapsed).toBe(0);
    expect(component.tenureDays).toBe(0);
    expect(component.tenureProgressPct).toBe(0);
    expect(component.collectedPct).toBe(0);
    expect(component.interestModeLabel).toBe('—');

    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const inNinetyDays = new Date(Date.now() + 90 * 86_400_000).toISOString();
    component.loan = {
      loanId: 7,
      loanNumber: 'LN-7',
      startDate: tenDaysAgo,
      expectedEndDate: inNinetyDays,
      interestMode: 'UpfrontDeduction',
      status: 'npa' as never
    };
    expect(component.daysElapsed).toBeGreaterThanOrEqual(9);
    expect(component.tenureDays).toBe(100);
    expect(component.interestModeLabel).toBe('Upfront Deduction');
    expect(component.agingStatus.label).toBe('Red');

    component.loan = { loanId: 8, loanNumber: 'LN-8', startDate: 'invalid', expectedEndDate: 'invalid', interestMode: 'AddOn', status: 'overdue' as never };
    expect(component.daysElapsed).toBe(0);
    expect(component.tenureDays).toBe(0);
    expect(component.interestModeLabel).toBe('Add-on Interest');
    expect(component.agingStatus.label).toBe('Yellow');

    component.loan = { loanId: 9, loanNumber: 'LN-9', interestMode: 'CustomMode' };
    expect(component.interestModeLabel).toBe('CustomMode');
  });

  it('supports drawer mode with valid and invalid entityId and delegates customer link click', async () => {
    fixture.componentRef.setInput('inDrawer', true);
    fixture.componentRef.setInput('entityId', 0);
    fixture.detectChanges();
    expect(component.error).toBe('Invalid loan ID.');
    expect(component.isLoading).toBeFalse();

    const openCustomerSpy = spyOn((component as unknown as { entityDrawer: { openCustomer: (id: number, push: boolean) => void } }).entityDrawer, 'openCustomer');
    const event = { preventDefault: jasmine.createSpy('preventDefault') } as unknown as Event;
    component.openCustomerDetail(15, event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(openCustomerSpy).toHaveBeenCalledWith(15, true);

    fixture.componentRef.setInput('entityId', 55);
    fixture.detectChanges();
    http.expectOne(`${rootUrl}/api/loans/55`).flush(new Blob([JSON.stringify({ loanId: 55, loanNumber: 'LN-055', isClosed: true })]));
    await waitFor(() => !component.isLoading);
    expect(component.loan?.loanId).toBe(55);

    await component.openRecordCollection();
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('opens EditLoanDialogComponent, refreshes loan detail, and shows toast on success', async () => {
    component.loan = { loanId: 9, loanNumber: 'LN-009', dailyDueAmount: 100, balanceAmount: 500, isClosed: false };
    component.customerDisplayName = 'Mr. leo';
    const ref = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    ref.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(ref);

    component.openEditLoan();

    expect(dialog.open).toHaveBeenCalledWith(EditLoanDialogComponent, jasmine.objectContaining({
      width: '460px',
      disableClose: true,
      data: { loan: component.loan, customerName: 'Mr. leo' }
    }));
    expect(toast.success).toHaveBeenCalledWith('Loan updated');
    http.expectOne(`${rootUrl}/api/loans/9`).flush(new Blob([JSON.stringify({ loanId: 9, loanNumber: 'LN-009', dailyDueAmount: 150 })]));
    await waitFor(() => !component.isLoading);
    expect(component.loan?.dailyDueAmount).toBe(150);
  });

  it('does not open edit loan dialog without a loaded loanId or reload on cancel', () => {
    component.openEditLoan();
    expect(dialog.open).not.toHaveBeenCalled();

    component.loan = { loanId: 9, loanNumber: 'LN-009', dailyDueAmount: 100 };
    const ref = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    ref.afterClosed.and.returnValue(of(undefined));
    dialog.open.and.returnValue(ref);

    component.openEditLoan();
    expect(toast.success).not.toHaveBeenCalled();
    http.expectNone(`${rootUrl}/api/loans/9`);
  });
});

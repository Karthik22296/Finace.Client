import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatDialog } from '@angular/material/dialog';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerInputEvent } from '@angular/material/datepicker';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Collection } from '../../../../api/models/collection';
import { AuthService } from '../../../core/services/auth.service';
import { TableLayoutService } from '../../../core/services/table-layout.service';
import { ToastService } from '../../../core/services/toast.service';
import { CollectionVerifyComponent } from './collection-verify.component';
import { EditCollectionAmountDialogComponent } from './edit-collection-amount-dialog.component';
import { ReverseCollectionDialogComponent } from './reverse-collection-dialog.component';

async function waitForVerification(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error('Collection verification state did not settle.');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('CollectionVerifyComponent', () => {
  let http: HttpTestingController;
  let component: CollectionVerifyComponent;
  let auth: jasmine.SpyObj<AuthService>;
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  const rootUrl = 'https://api.example.test';

  function item(overrides: Record<string, unknown> = {}): Collection {
    return {
      collectionId: 1,
      customerId: 10,
      loanId: 20,
      amountPaid: 100,
      paymentMode: 0,
      verificationStatus: 0,
      collectionCode: 'COL-001',
      remarks: '',
      loan: { loanNumber: 'LN-020' },
      customer: { fullName: 'Asha Kumar' },
      ...overrides
    } as unknown as Collection;
  }

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['currentUser', 'hasAnyRole']);
    auth.currentUser.and.returnValue({ branchId: 7 } as never);
    auth.hasAnyRole.and.returnValue(true);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [CollectionVerifyComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNativeDateAdapter(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    TestBed.overrideComponent(CollectionVerifyComponent, { set: { template: '' } });
    spyOn(TestBed.inject(TableLayoutService), 'loadFromServer').and.returnValue(of(null));
    http = TestBed.inject(HttpTestingController);
    component = TestBed.createComponent(CollectionVerifyComponent).componentInstance;
    (component as unknown as { dialog: MatDialog }).dialog = dialog;
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  function flushCollectionLoad(records: unknown[], customers: unknown[] = []): void {
    const collectionRequests = http.match(req => req.url === `${rootUrl}/api/collections`);
    const customerRequests = http.match(req => req.url === `${rootUrl}/api/customers`);
    const collectionRequest = collectionRequests.find(request => !request.cancelled);
    if (!collectionRequest) throw new Error('No active collections request was found.');
    expect(collectionRequest.request.params.get('date')).toBe(component.selectedDate);
    expect(collectionRequest.request.params.get('branchId')).toBe('7');
    collectionRequest.flush(new Blob([JSON.stringify(records)]));
    customerRequests.filter(request => !request.cancelled).forEach(request => request.flush(new Blob([JSON.stringify(customers)])));
  }

  it('loads collections, maps customers, computes status counts and totals only non-rejected cash payments', async () => {
    component.ngOnInit();
    flushCollectionLoad([
      item({ collectionId: 1, amountPaid: 100, paymentMode: 0, verificationStatus: 0, customerId: 10 }),
      item({ collectionId: 2, amountPaid: 50, paymentMode: 0, verificationStatus: 1, customerId: 11, customer: null }),
      item({ collectionId: 3, amountPaid: 200, paymentMode: 1, verificationStatus: 0 }),
      item({ collectionId: 4, amountPaid: 20, paymentMode: 0, verificationStatus: 3 }),
      item({ collectionId: 5, amountPaid: 300, paymentMode: 2, verificationStatus: 2 })
    ], [
      { customerId: 11, fullName: 'Bala Customer' }
    ]);
    await waitForVerification(() => !component.isLoading);

    expect(component.allCollections).toHaveSize(5);
    expect(component.allCollections[1].customer?.fullName).toBe('Bala Customer');
    expect(component.totalAmount).toBe(150);
    expect(component.pendingCount).toBe(2);
    expect(component.verifiedCount).toBe(1);
    expect(component.rejectedCount).toBe(1);
    expect(component.filteredRows).toHaveSize(5);
    expect(component.hasError).toBeFalse();
  });

  it('shows a useful error state and can retry a failed collection load', () => {
    component.ngOnInit();
    http.expectOne(req => req.url === `${rootUrl}/api/collections`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeTrue();
    expect(component.errorMessage).toBe('Failed to load collections for verification. Please verify your connection.');

    component.retryLoad();
    flushCollectionLoad([], []);
    expect(component.hasError).toBeFalse();
  });

  it('calculates physical cash difference and validates entered cash values', () => {
    component.totalAmount = 123.456;
    expect(component.difference).toBeNull();
    expect(component.isPhysicalCashEntered).toBeFalse();

    component.onPhysicalCashCount('150.127');
    expect(component.physicalCashCount).toBe(150.13);
    expect(component.difference).toBe(26.67);
    expect(component.isPhysicalCashEntered).toBeTrue();

    component.onPhysicalCashCount('-1');
    expect(component.physicalCashCount).toBeNull();
    component.onPhysicalCashCount('not a number');
    expect(component.difference).toBeNull();
    component.onPhysicalCashCount('  ');
    expect(component.physicalCashCount).toBeNull();
  });

  it('reloads for a new verification date, resets cash count and scrolls viewport to top', () => {
    const scrollToIndex = jasmine.createSpy('scrollToIndex');
    (component as unknown as { viewport: { scrollToIndex: jasmine.Spy } }).viewport = { scrollToIndex };

    component.selectedDate = '2026-12-28';
    component.physicalCashCount = 500;
    component.onVerificationDateChange('2026-12-28');
    http.expectNone(req => req.url === `${rootUrl}/api/collections`);

    component.onVerificationDateChange('2026-12-27');
    expect(component.selectedDate).toBe('2026-12-27');
    expect(component.physicalCashCount).toBeNull();
    expect(scrollToIndex).toHaveBeenCalledWith(0);
    flushCollectionLoad([], []);
  });

  it('filters precomputed rows by customer, loan, payment mode (0=Cash, 1=UPI, 2=Bank, 3=Other) and status', () => {
    component.allCollections = [
      item({ collectionId: 1, customer: { fullName: 'Asha Kumar' }, loan: { loanNumber: 'LN-001' }, customerId: 11, paymentMode: 0, verificationStatus: 0 }),
      item({ collectionId: 2, collectionCode: 'COL-002', customer: { fullName: 'Bala' }, loan: { loanNumber: 'LN-002' }, customerId: 22, paymentMode: 1, verificationStatus: 1 }),
      item({ collectionId: 3, customer: null, loan: null, customerId: 33, loanId: 3, paymentMode: 2, verificationStatus: 3 }),
      item({ collectionId: 4, customer: { fullName: 'Devi' }, loan: { loanNumber: 'LN-004' }, customerId: 44, paymentMode: 3, verificationStatus: 2 })
    ];

    component.onCustomerFilterChange('asha');
    expect(component.filteredRows.map(row => row.collectionId)).toEqual([1]);

    component.onCustomerFilterChange('');
    component.onLoanFilterChange('LN-002');
    expect(component.filteredRows.map(row => row.collectionId)).toEqual([2]);

    component.onLoanFilterChange('');
    component.onPaymentModeAutocomplete('Bank');
    expect(component.filteredRows.map(row => row.collectionId)).toEqual([3]);

    component.onPaymentModeAutocomplete('Other');
    expect(component.filteredRows.map(row => row.collectionId)).toEqual([4]);

    component.onPaymentModeAutocomplete('Any');
    component.onStatusAutocomplete('Rejected');
    expect(component.filteredRows.map(row => row.collectionId)).toEqual([3]);

    component.onStatusAutocomplete('');
    expect(component.filteredRows).toHaveSize(4);

    component.onPaymentModeOptionSelected({ option: { value: 'UPI' } } as MatAutocompleteSelectedEvent);
    expect(component.filteredRows.map(row => row.collectionId)).toEqual([2]);

    component.onPaymentModeOptionSelected({ option: { value: 'Any' } } as MatAutocompleteSelectedEvent);
    component.onStatusOptionSelected({ option: { value: 'Approved' } } as MatAutocompleteSelectedEvent);
    expect(component.filteredRows.map(row => row.collectionId)).toEqual([4]);
  });

  it('maps backend PaymentMode enum, status pill classes and icons accurately', () => {
    expect(component.getLoanNumber(item())).toBe('LN-020');
    expect(component.getLoanNumber(item({ loan: null, loanId: 9 }))).toBe('LN-9');
    expect(component.getLoanNumber(item({ loan: null, loanId: undefined }))).toBe('—');

    expect(component.getPaymentModeName(0)).toBe('Cash');
    expect(component.getPaymentModeName(1)).toBe('UPI');
    expect(component.getPaymentModeName(2)).toBe('Bank');
    expect(component.getPaymentModeName(3)).toBe('Other');
    expect(component.getPaymentModeName(99)).toBe('Unknown');
    expect(component.getPaymentModeIcon(0)).toBe('payments');
    expect(component.getPaymentModeIcon(1)).toBe('phone_android');
    expect(component.getPaymentModeIcon(2)).toBe('account_balance');
    expect(component.getPaymentModeIcon(3)).toBe('more_horiz');
    expect(component.getPaymentModeIcon(99)).toBe('help_outline');

    expect(component.getStatusName(0)).toBe('Pending');
    expect(component.getStatusName(1)).toBe('Verified');
    expect(component.getStatusName(2)).toBe('Approved');
    expect(component.getStatusName(3)).toBe('Rejected');
    expect(component.getStatusName(8)).toBe('Unknown');
    expect(component.getStatusPillClass(0)).toContain('status-pill--pending');
    expect(component.getStatusPillClass(1)).toContain('status-pill--info');
    expect(component.getStatusPillClass(2)).toContain('status-pill--success');
    expect(component.getStatusPillClass(3)).toContain('status-pill--rejected');
    expect(component.getStatusPillClass(9)).toBe('status-pill status-pill--neutral');
  });

  it('allows editing only Pending/Verified statuses and tracks edited remarks', () => {
    expect(component.canEditAmount(0)).toBeTrue();
    expect(component.canEditAmount(1)).toBeTrue();
    expect(component.canEditAmount(2)).toBeFalse();
    expect(component.canEditAmount(3)).toBeFalse();
    expect(component.isAmountEdited(item({ collectionId: 4 }))).toBeFalse();
    expect(component.isAmountEdited(item({ remarks: 'Adjustment: correction' }))).toBeTrue();
  });

  it('opens EditCollectionAmountDialogComponent and saves the adjusted amount immutably', () => {
    const rowRecord = item({ collectionId: 16, amountPaid: 100, paymentMode: 0, verificationStatus: 0 });
    component.allCollections = [rowRecord];
    component.applyFilters();
    const row = component.filteredRows[0];

    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of({ amount: 125.5, reason: 'Corrected cash count' }));
    dialog.open.and.returnValue(dialogRef);

    component.openEditAmountDialog(row);

    expect(dialog.open).toHaveBeenCalledWith(EditCollectionAmountDialogComponent, jasmine.objectContaining({
      width: '460px',
      disableClose: true,
      data: {
        collectionId: 16,
        customerName: 'Asha Kumar',
        loanNumber: 'LN-020',
        currentAmount: 100
      }
    }));

    const request = http.expectOne(`${rootUrl}/api/collections/16`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(jasmine.objectContaining({
      amountPaid: 125.5,
      remarks: jasmine.stringMatching(/Adjustment: Corrected cash count/)
    }));
    request.flush(new Blob(['{}']));

    expect(component.allCollections[0]).not.toBe(rowRecord);
    expect(component.allCollections[0].amountPaid).toBe(125.5);
    expect(component.allCollections[0].remarks).toContain('amount changed from 100.00 to 125.50');
    expect(component.filteredRows[0].amountPaid).toBe(125.5);
    expect(component.filteredRows[0].isEdited).toBeTrue();
    expect(component.totalAmount).toBe(125.5);
    expect(component.isAmountSaving(16)).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Collection amount updated');
  });

  it('does not open the edit dialog for ineligible, unidentified or busy rows', () => {
    component.allCollections = [
      item({ collectionId: undefined, verificationStatus: 0 }),
      item({ collectionId: 30, verificationStatus: 2 })
    ];
    component.applyFilters();

    component.openEditAmountDialog(component.filteredRows[0]);
    component.openEditAmountDialog(component.filteredRows[1]);
    expect(dialog.open).not.toHaveBeenCalled();

    component.allCollections = [item({ collectionId: 31, verificationStatus: 0 })];
    component.applyFilters();
    component.verifyCollection(31);
    component.openEditAmountDialog(component.filteredRows[0]);
    expect(dialog.open).not.toHaveBeenCalled();

    http.expectOne(`${rootUrl}/api/collections/31/verify`).flush(new Blob(['{}']));
    flushCollectionLoad([], []);
  });

  it('does not submit an update when the edit dialog is cancelled or fails to save', () => {
    component.allCollections = [item({ collectionId: 32, amountPaid: 100, remarks: 'Old note' })];
    component.applyFilters();

    const cancelRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    cancelRef.afterClosed.and.returnValue(of(undefined));
    dialog.open.and.returnValue(cancelRef);
    component.openEditAmountDialog(component.filteredRows[0]);
    http.expectNone(`${rootUrl}/api/collections/32`);

    const saveRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    saveRef.afterClosed.and.returnValue(of({ amount: 140, reason: 'Cash recount' }));
    dialog.open.and.returnValue(saveRef);
    component.openEditAmountDialog(component.filteredRows[0]);

    const request = http.expectOne(`${rootUrl}/api/collections/32`);
    expect(request.request.body.remarks).toContain('Old note | Adjustment: Cash recount');
    request.flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });

    expect(toast.error).toHaveBeenCalledWith('Unable to update amount. Please try again.');
    expect(component.allCollections[0].amountPaid).toBe(100);
    expect(component.isAmountSaving(32)).toBeFalse();
  });

  it('requires identifiers before verify, approve or reject actions', () => {
    component.verifyCollection(undefined);
    component.approveCollection(undefined);
    component.rejectCollection(undefined);
    http.expectNone(request => request.url.includes('/verify'));
    http.expectNone(request => request.url.includes('/approve'));
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('verifies and approves collection records and refreshes after success', () => {
    component.verifyCollection(80);
    const verified = http.expectOne(`${rootUrl}/api/collections/80/verify`);
    expect(verified.request.method).toBe('POST');
    verified.flush(new Blob(['{}']));
    expect(toast.success).toHaveBeenCalledWith('Collection verified');
    flushCollectionLoad([], []);

    component.approveCollection(81);
    const approved = http.expectOne(`${rootUrl}/api/collections/81/approve`);
    expect(approved.request.method).toBe('POST');
    approved.flush(new Blob(['{}']));
    expect(toast.success).toHaveBeenCalledWith('Collection approved');
    flushCollectionLoad([], []);
  });

  it('reports failures from verify, approve and reject actions', () => {
    component.verifyCollection(82);
    http.expectOne(`${rootUrl}/api/collections/82/verify`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to verify collection');

    component.approveCollection(83);
    http.expectOne(`${rootUrl}/api/collections/83/approve`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to approve collection');

    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of('Amount was incorrect'));
    dialog.open.and.returnValue(dialogRef);
    component.rejectCollection(85);
    http.expectOne(`${rootUrl}/api/collections/85/reject`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to reject collection');
  });

  it('opens the reject dialog and submits only a non-empty string reason', () => {
    const emptyRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    emptyRef.afterClosed.and.returnValue(of('   '));
    dialog.open.and.returnValue(emptyRef);
    component.rejectCollection(22);
    http.expectNone(request => request.url.includes('/api/collections/22/reject'));

    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of('  Amount mismatch  '));
    dialog.open.and.returnValue(dialogRef);
    component.rejectCollection(21);

    const request = http.expectOne(`${rootUrl}/api/collections/21/reject`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ reason: 'Amount mismatch' });
    request.flush(new Blob(['{}']));
    flushCollectionLoad([], []);
    expect(toast.success).toHaveBeenCalledWith('Collection rejected');
  });

  it('ignores stale collection and customer responses when a newer load has started', async () => {
    component.ngOnInit();
    component.loadCollections();

    const collectionRequests = http.match(req => req.url === `${rootUrl}/api/collections`);
    const customerRequests = http.match(req => req.url === `${rootUrl}/api/customers`);
    expect(collectionRequests).toHaveSize(2);
    expect(customerRequests).toHaveSize(2);

    collectionRequests[1].flush(new Blob([JSON.stringify([
      item({ collectionId: 61, collectionCode: 'CURRENT', amountPaid: 125 })
    ])]));
    customerRequests[1].flush(new Blob(['[]']));
    await waitForVerification(() => !component.isLoading);

    expect(component.allCollections.map(row => row.collectionCode)).toEqual(['CURRENT']);
    expect(component.totalAmount).toBe(125);

    collectionRequests[0].flush(new Blob([JSON.stringify([
      item({ collectionId: 62, collectionCode: 'STALE', amountPaid: 999 })
    ])]));
    customerRequests[0].flush(new Blob(['[]']));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(component.allCollections.map(row => row.collectionCode)).toEqual(['CURRENT']);
    expect(component.totalAmount).toBe(125);
  });

  it('loads without a branch filter when no user is signed in', async () => {
    auth.currentUser.and.returnValue(null);
    component.ngOnInit();

    const collections = http.expectOne(req => req.url === `${rootUrl}/api/collections`);
    const customers = http.expectOne(req => req.url === `${rootUrl}/api/customers`);
    expect(collections.request.params.has('branchId')).toBeFalse();
    expect(customers.request.params.has('branchId')).toBeFalse();

    collections.flush(new Blob(['[]']));
    customers.flush(new Blob(['[]']));
    await waitForVerification(() => !component.isLoading);
    expect(component.hasError).toBeFalse();
  });

  it('exposes the full filtered array directly to virtual scroll without manual slicing', () => {
    component.allCollections = Array.from({ length: 120 }, (_, index) => item({
      collectionId: index + 1,
      collectionCode: `COL-${index + 1}`
    }));
    component.applyFilters();

    expect(component.filteredRows).toHaveSize(120);
    expect(component.trackByRow(0, component.filteredRows[0])).toBe(1);
  });

  it('opens loan and customer drawers on normal clicks and preserves modifier clicks', () => {
    const openLoan = spyOn(component.entityDrawer, 'openLoan');
    const openCustomer = spyOn(component.entityDrawer, 'openCustomer');
    const normal = { metaKey: false, ctrlKey: false, shiftKey: false, button: 0, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openLoanDrawer(12, normal);
    component.openCustomerDrawer(34, normal);
    expect(normal.preventDefault).toHaveBeenCalledTimes(2);
    expect(openLoan).toHaveBeenCalledWith(12);
    expect(openCustomer).toHaveBeenCalledWith(34);

    const middle = { metaKey: false, ctrlKey: false, shiftKey: false, button: 1, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openLoanDrawer(56, middle);
    component.openCustomerDrawer(78, middle);
    expect(middle.preventDefault).not.toHaveBeenCalled();
  });

  it('exposes Reverse only on approved positive payments for permitted roles', () => {
    component.allCollections = [
      item({ collectionId: 1, verificationStatus: 0, amountPaid: 100 }),
      item({ collectionId: 2, verificationStatus: 1, amountPaid: 100 }),
      item({ collectionId: 3, verificationStatus: 2, amountPaid: 100, entryType: 'Payment' }),
      item({ collectionId: 4, verificationStatus: 2, amountPaid: 0, entryType: 'Payment' }),
      item({ collectionId: 5, verificationStatus: 2, amountPaid: 100, entryType: 'MissedVisit' }),
      item({ collectionId: 6, verificationStatus: 3, amountPaid: 100 })
    ];

    auth.hasAnyRole.and.returnValue(true);
    component.applyFilters();
    expect(component.filteredRows.map(row => row.canReverse)).toEqual([false, false, true, false, false, false]);

    auth.hasAnyRole.and.returnValue(false);
    component.applyFilters();
    expect(component.filteredRows.every(row => !row.canReverse)).toBeTrue();
  });

  it('opens ReverseCollectionDialogComponent and reloads collections on success', () => {
    auth.hasAnyRole.and.returnValue(true);
    component.allCollections = [
      item({ collectionId: 44, verificationStatus: 2, amountPaid: 250, collectionCode: 'COL-044' })
    ];
    component.applyFilters();
    const row = component.filteredRows[0];

    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    component.reverseCollection(row);

    expect(dialog.open).toHaveBeenCalledWith(ReverseCollectionDialogComponent, jasmine.objectContaining({
      width: '500px',
      disableClose: true,
      data: {
        collectionId: 44,
        collectionCode: 'COL-044',
        customerName: 'Asha Kumar',
        loanNumber: 'LN-020',
        amountPaid: 250
      }
    }));
    expect(toast.success).toHaveBeenCalledWith('Collection reversed with immutable ledger entry');
    flushCollectionLoad([], []);
  });

  it('does not open reverse dialog when ineligible or cancelled', () => {
    auth.hasAnyRole.and.returnValue(true);
    component.allCollections = [
      item({ collectionId: 45, verificationStatus: 1, amountPaid: 250 }),
      item({ collectionId: 46, verificationStatus: 2, amountPaid: 250 })
    ];
    component.applyFilters();

    component.reverseCollection(component.filteredRows[0]);
    expect(dialog.open).not.toHaveBeenCalled();

    const cancelRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    cancelRef.afterClosed.and.returnValue(of(false));
    dialog.open.and.returnValue(cancelRef);
    component.reverseCollection(component.filteredRows[1]);
    expect(toast.success).not.toHaveBeenCalled();
    http.expectNone(req => req.url === `${rootUrl}/api/collections`);
  });

  it('updates selected date and reloads when picking a date from Material datepicker', () => {
    const target = new Date(2026, 11, 25);
    component.onVerificationMatDateChange({ value: null } as MatDatepickerInputEvent<Date>);
    http.expectNone(req => req.url === `${rootUrl}/api/collections`);

    component.onVerificationMatDateChange({ value: target } as MatDatepickerInputEvent<Date>);
    expect(component.selectedDate).toBe('2026-12-25');
    expect(component.selectedDateValue.getFullYear()).toBe(2026);
    expect(component.selectedDateValue.getMonth()).toBe(11);
    expect(component.selectedDateValue.getDate()).toBe(25);
    flushCollectionLoad([], []);
  });

  it('opens receipt dialog with collection details and fallback values', () => {
    component.selectedDate = '2026-12-31';
    component.allCollections = [
      item({ collectionId: 77, collectionCode: 'COL-077', amountPaid: 300, collector: { fullName: 'Ravi' } }),
      item({ collectionId: 78, collectionCode: '', amountPaid: 400, collector: undefined, collectorId: '' })
    ];
    component.applyFilters();

    component.openReceiptDialog(component.filteredRows[0]);
    expect(dialog.open).toHaveBeenCalledWith(
      jasmine.any(Function),
      jasmine.objectContaining({
        data: jasmine.objectContaining({
          receiptNumber: 'COL-077',
          amountPaid: 300,
          collectorName: 'Ravi',
          collectionDate: '2026-12-31'
        })
      })
    );

    dialog.open.calls.reset();
    component.openReceiptDialog({ ...component.filteredRows[1], collectionId: undefined });
    expect(dialog.open).toHaveBeenCalledWith(
      jasmine.any(Function),
      jasmine.objectContaining({
        data: jasmine.objectContaining({
          receiptNumber: 'REC-0',
          collectorName: 'Staff'
        })
      })
    );
  });
});

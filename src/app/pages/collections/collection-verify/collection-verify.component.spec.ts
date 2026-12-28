import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Collection } from '../../../../api/models/collection';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { CollectionVerifyComponent } from './collection-verify.component';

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
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['currentUser']);
    auth.currentUser.and.returnValue({ branchId: 7 } as never);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [CollectionVerifyComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    TestBed.overrideComponent(CollectionVerifyComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    component = TestBed.createComponent(CollectionVerifyComponent).componentInstance;
    (component as any).dialog = dialog;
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

  it('loads collections, maps customers and totals only non-rejected cash payments', async () => {
    component.ngOnInit();
    flushCollectionLoad([
      item({ collectionId: 1, amountPaid: 100, paymentMode: 0, verificationStatus: 0, customerId: 10 }),
      item({ collectionId: 2, amountPaid: 50, paymentMode: 0, verificationStatus: 1, customerId: 11, customer: null }),
      item({ collectionId: 3, amountPaid: 200, paymentMode: 1, verificationStatus: 0 }),
      item({ collectionId: 4, amountPaid: 20, paymentMode: 0, verificationStatus: 3 })
    ], [
      { customerId: 11, fullName: 'Bala Customer' }
    ]);
    await waitForVerification(() => !component.isLoading);

    expect(component.allCollections.length).toBe(4);
    expect(component.allCollections[1].customer?.fullName).toBe('Bala Customer');
    expect(component.totalAmount).toBe(150);
    expect(component.filteredCollections.length).toBe(4);
    expect(component.visibleCollections.length).toBe(4);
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

  it('reloads for a new verification date and resets active amount edits and cash count', () => {
    component.selectedDate = '2026-12-28';
    component.physicalCashCount = 500;
    component.editingAmountId = 11;
    component.editingAmount = '125';
    component.onVerificationDateChange('2026-12-28');
    http.expectNone(req => req.url === `${rootUrl}/api/collections`);

    component.onVerificationDateChange('2026-12-27');
    expect(component.selectedDate).toBe('2026-12-27');
    expect(component.physicalCashCount).toBeNull();
    expect(component.editingAmountId).toBeNull();
    flushCollectionLoad([], []);
  });

  it('filters collections by customer, loan, payment mode and verification status', () => {
    component.allCollections = [
      item({ collectionId: 1, customer: { fullName: 'Asha Kumar' }, loan: { loanNumber: 'LN-001' }, customerId: 11, paymentMode: 0, verificationStatus: 0 }),
      item({ collectionId: 2, collectionCode: 'COL-002', customer: { fullName: 'Bala' }, loan: { loanNumber: 'LN-002' }, customerId: 22, paymentMode: 1, verificationStatus: 1 }),
      item({ collectionId: 3, customer: null, loan: null, customerId: 33, loanId: 3, paymentMode: 2, verificationStatus: 3 })
    ];

    component.customerFilter = 'asha';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([1]);

    component.customerFilter = '';
    component.loanFilter = 'LN-002';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([2]);

    component.loanFilter = '';
    component.customerFilter = 'COL-002';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([2]);

    component.customerFilter = '33';
    component.paymentModeFilter = '2';
    component.statusFilter = '3';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([3]);

    component.customerFilter = '';
    component.paymentModeFilter = '0';
    component.statusFilter = '0';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([1]);
  });

  it('updates individual filters through their change handlers', () => {
    component.allCollections = [item({ collectionId: 1 }), item({ collectionId: 2, customerId: 99 })];
    component.onCustomerFilterChange('99');
    expect(component.customerFilter).toBe('99');
    expect(component.filteredCollections.length).toBe(1);
    component.onLoanFilterChange('20');
    expect(component.loanFilter).toBe('20');
    component.onPaymentModeFilterChange('0');
    expect(component.paymentModeFilter).toBe('0');
    component.onStatusFilterChange('0');
    expect(component.statusFilter).toBe('0');
    expect(component.filteredCollections.length).toBe(1);
  });

  it('loads more rows when scrolling near the bottom and ignores distant scrolls', () => {
    component.allCollections = Array.from({ length: 120 }, (_, index) => item({
      collectionId: index + 1,
      collectionCode: `COL-${index + 1}`
    }));
    component.applyFilters();
    expect(component.visibleCollections.length).toBe(50);
    expect(component.hasMoreRecords).toBeTrue();

    component.onTableScroll({ target: { scrollHeight: 2000, scrollTop: 100, clientHeight: 500 } } as unknown as Event);
    expect(component.visibleCount).toBe(50);

    component.onTableScroll({ target: { scrollHeight: 2000, scrollTop: 1400, clientHeight: 500 } } as unknown as Event);
    expect(component.visibleCount).toBe(100);
    expect(component.visibleCollections.length).toBe(100);

    component.onTableScroll({ target: { scrollHeight: 2000, scrollTop: 2000, clientHeight: 500 } } as unknown as Event);
    expect(component.visibleCount).toBe(120);
    expect(component.hasMoreRecords).toBeFalse();
  });

  it('formats loan numbers, payment modes, statuses and presentation classes', () => {
    expect(component.getLoanNumber(item())).toBe('LN-020');
    expect(component.getLoanNumber(item({ loan: null, loanId: 9 }))).toBe('LN-9');
    expect(component.getLoanNumber(item({ loan: null, loanId: undefined }))).toBe('—');

    expect(component.getPaymentModeName(0)).toBe('Cash');
    expect(component.getPaymentModeName(1)).toBe('UPI');
    expect(component.getPaymentModeName(2)).toBe('Bank Transfer');
    expect(component.getPaymentModeName(3)).toBe('Cheque');
    expect(component.getPaymentModeName(99)).toBe('Unknown');
    expect(component.isUpiPayment(1)).toBeTrue();
    expect(component.getPaymentModeIcon(0)).toBe('payments');
    expect(component.getPaymentModeIcon(1)).toBe('phone_android');
    expect(component.getPaymentModeIcon(2)).toBe('account_balance');

    expect(component.getStatusName(0)).toBe('Pending');
    expect(component.getStatusName(1)).toBe('Verified');
    expect(component.getStatusName(2)).toBe('Approved');
    expect(component.getStatusName(3)).toBe('Rejected');
    expect(component.getStatusName(8)).toBe('Unknown');
    expect(component.getStatusIcon(0)).toBe('schedule');
    expect(component.getStatusIcon(3)).toBe('cancel');
    expect(component.getStatusIcon(2)).toBe('check_circle');
    expect(component.getStatusClass(0)).toBe('pending');
    expect(component.getStatusClass(1)).toBe('verified');
    expect(component.getStatusClass(2)).toBe('approved');
    expect(component.getStatusClass(3)).toBe('rejected');
    expect(component.getStatusClass(9)).toBe('');
    expect(component.isPendingStatus(0)).toBeTrue();
    expect(component.isVerifiedStatus(1)).toBeTrue();
    expect(component.isRejectedStatus(3)).toBeTrue();
  });

  it('allows editing only eligible statuses and tracks edited remarks', () => {
    expect(component.canEditAmount(0)).toBeTrue();
    expect(component.canEditAmount(1)).toBeTrue();
    expect(component.canEditAmount(2)).toBeFalse();
    expect(component.canEditAmount(3)).toBeFalse();
    expect(component.isAmountEdited(item({ collectionId: 4 }))).toBeFalse();
    expect(component.isAmountEdited(item({ remarks: 'Adjustment: correction' }))).toBeTrue();
  });

  it('starts and cancels an amount edit and blocks switching to another active row', () => {
    const first = item({ collectionId: 1, amountPaid: 99 });
    const second = item({ collectionId: 2, amountPaid: 50 });
    component.startAmountEdit(item({ collectionId: undefined }));
    expect(component.editingAmountId).toBeNull();

    component.startAmountEdit(first);
    expect(component.editingAmountId).toBe(1);
    expect(component.editingAmount).toBe('99');
    component.startAmountEdit(second);
    expect(component.blockedAmountEditId).toBe(2);
    expect(component.blockedAmountEditMessage).toContain('Finish or cancel');

    component.cancelAmountEdit();
    expect(component.editingAmountId).toBeNull();
    expect(component.editingAmount).toBe('');
    expect(component.amountEditError).toBe('');
  });

  it('tracks amount changes and handles focus, Escape and Enter interactions', () => {
    const row = item({ collectionId: 5, amountPaid: 100 });
    component.startAmountEdit(row);
    component.onAmountInput('125.50');
    expect(component.hasAmountChanged(row)).toBeTrue();
    component.onAmountReasonInput('Cash counted incorrectly');
    expect(component.editingAmountReason).toBe('Cash counted incorrectly');

    const input = document.createElement('input');
    const blur = spyOn(input, 'blur');
    const preventEnter = jasmine.createSpy('preventEnter');
    component.onAmountKeydown({ key: 'Enter', target: input, preventDefault: preventEnter } as unknown as KeyboardEvent);
    expect(blur).toHaveBeenCalled();
    expect(preventEnter).toHaveBeenCalled();

    const preventEscape = jasmine.createSpy('preventEscape');
    component.onAmountKeydown({ key: 'Escape', target: input, preventDefault: preventEscape } as unknown as KeyboardEvent);
    expect(component.editingAmountId).toBeNull();
    expect(preventEscape).toHaveBeenCalled();
  });

  it('validates amount changes and reasons before submitting an update', () => {
    const row = item({ collectionId: 15, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '0';
    component.saveAmount(row);
    expect(component.amountEditError).toBe('Enter a valid amount greater than zero.');
    http.expectNone(request => request.url.includes('/api/collections/15'));

    component.editingAmount = '100';
    component.saveAmount(row);
    expect(component.editingAmountId).toBeNull();
    http.expectNone(request => request.url.includes('/api/collections/15'));

    component.startAmountEdit(row);
    component.editingAmount = '125';
    component.saveAmount(row);
    expect(component.amountEditError).toBe('Add a reason for this adjustment to save.');
    http.expectNone(request => request.url.includes('/api/collections/15'));
  });

  it('saves a valid amount adjustment, updates remarks and recalculates the cash total', () => {
    const row = item({ collectionId: 16, amountPaid: 100, paymentMode: 0, verificationStatus: 0 });
    component.allCollections = [row];
    component.startAmountEdit(row);
    component.editingAmount = '125.50';
    component.editingAmountReason = 'Corrected cash count';
    component.saveAmount(row);

    const request = http.expectOne(`${rootUrl}/api/collections/16`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(jasmine.objectContaining({
      amountPaid: 125.5,
      remarks: jasmine.stringMatching(/Adjustment: Corrected cash count/)
    }));
    request.flush(new Blob(['{}']));

    expect(row.amountPaid).toBe(125.5);
    expect(row.remarks).toContain('amount changed from 100.00 to 125.50');
    expect(component.totalAmount).toBe(125.5);
    expect(component.isAmountEdited(row)).toBeTrue();
    expect(component.editingAmountId).toBeNull();
    expect(component.isAmountSaving(16)).toBeFalse();
  });

  it('does not save when an action is already pending and supports action-state lookups', () => {
    const row = item({ collectionId: 17, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '110';
    component.editingAmountReason = 'Correction';
    component.verifyCollection(17);
    expect(component.isActionPending(17)).toBeTrue();
    component.saveAmount(row);
    http.expectOne(`${rootUrl}/api/collections/17/verify`).flush(new Blob(['{}']));
    flushCollectionLoad([], []);
    expect(component.isActionPending(17)).toBeFalse();
  });

  it('requires identifiers before verify or approve actions', () => {
    component.verifyCollection(undefined);
    component.approveCollection(undefined);
    component.rejectCollection(undefined);
    http.expectNone(request => request.url.includes('/verify'));
    http.expectNone(request => request.url.includes('/approve'));
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('opens the reject dialog and submits only a non-empty reason', () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of('  Amount mismatch  '));
    dialog.open.and.returnValue(dialogRef);
    component.rejectCollection(21);
    expect(dialog.open).toHaveBeenCalled();

    const request = http.expectOne(`${rootUrl}/api/collections/21/reject`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ reason: 'Amount mismatch' });
    request.flush(new Blob(['{}']));
    flushCollectionLoad([], []);
    expect(toast.success).toHaveBeenCalledWith('Collection rejected');
  });

  it('ignores a cancelled or empty rejection dialog result', () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of('   '));
    dialog.open.and.returnValue(dialogRef);
    component.rejectCollection(22);
    http.expectNone(request => request.url.includes('/api/collections/22/reject'));
  });

  it('ignores stale collection and customer responses when a newer load has started', async () => {
    component.ngOnInit();
    component.loadCollections();

    const collectionRequests = http.match(req => req.url === `${rootUrl}/api/collections`);
    const customerRequests = http.match(req => req.url === `${rootUrl}/api/customers`);
    expect(collectionRequests.length).toBe(2);
    expect(customerRequests.length).toBe(2);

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

  it('loads the verification queue without a branch filter for an unassigned user', async () => {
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

  it('uses a server-provided message when collection processing fails and a fallback otherwise', () => {
    (component as any).setError({ error: { message: 'Branch is inactive' } }, 'fallback');
    expect(component.errorMessage).toBe('Branch is inactive');
    expect(component.hasError).toBeTrue();
    expect(component.isLoading).toBeFalse();

    (component as any).setError({ error: { message: '' } }, 'Fallback message');
    expect(component.errorMessage).toBe('Fallback message');
  });

  it('ignores blank and unchanged date-filter values', () => {
    component.selectedDate = '2026-12-28';
    component.physicalCashCount = 75;

    component.onVerificationDateChange('');
    component.onVerificationDateChange('2026-12-28');

    expect(component.selectedDate).toBe('2026-12-28');
    expect(component.physicalCashCount).toBe(75);
    http.expectNone(req => req.url === `${rootUrl}/api/collections`);
  });

  it('covers unfiltered and fallback collection filter matches', () => {
    component.allCollections = [
      item({ collectionId: 70, customer: null, collectionCode: '', customerId: 700, loan: null, loanId: 70, paymentMode: undefined, verificationStatus: undefined }),
      item({ collectionId: 71, customer: { fullName: 'Asha' }, collectionCode: 'COL-71', customerId: 701, loan: { loanNumber: 'LN-71' }, loanId: 71, paymentMode: 0, verificationStatus: 1 })
    ];

    component.applyFilters();
    expect(component.filteredCollections.length).toBe(2);

    component.customerFilter = '700';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([70]);

    component.customerFilter = '';
    component.loanFilter = '70';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([70]);

    component.loanFilter = '';
    component.paymentModeFilter = 'cash';
    component.statusFilter = 'pending';
    component.applyFilters();
    expect(component.filteredCollections).toEqual([]);

    component.paymentModeFilter = 'all';
    component.statusFilter = 'all';
    component.customerFilter = 'no-match';
    component.applyFilters();
    expect(component.filteredCollections).toEqual([]);
  });

  it('ignores empty list scrolling and scrolls to the top when the table element exists', () => {
    const scrollTo = jasmine.createSpy('scrollTo');
    (component as any).tableScroll = { nativeElement: { scrollTo } };
    component.allCollections = [item({ collectionId: 72 })];

    component.applyFilters();

    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(component.visibleCollections.length).toBe(1);
  });

  it('cancels a focus-out edit when the amount is unchanged and valid', () => {
    const row = item({ collectionId: 73, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '100.00';

    component.onAmountEditorFocusOut({
      currentTarget: document.createElement('div'),
      relatedTarget: null
    } as unknown as FocusEvent, row);

    expect(component.editingAmountId).toBeNull();
    expect(component.amountEditError).toBe('');
  });

  it('validates an unchanged malformed amount when focus leaves the editor', () => {
    const row = item({ collectionId: 74, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '100.000';

    component.onAmountEditorFocusOut({
      currentTarget: document.createElement('div'),
      relatedTarget: null
    } as unknown as FocusEvent, row);

    expect(component.editingAmountId).toBe(74);
    expect(component.amountEditError).toBe('Enter a valid amount before leaving this field.');
  });

  it('saves a changed amount when the editor loses focus', () => {
    const row = item({ collectionId: 75, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '110';
    component.editingAmountReason = 'Cash correction';

    component.onAmountEditorFocusOut({
      currentTarget: document.createElement('div'),
      relatedTarget: null
    } as unknown as FocusEvent, row);

    const request = http.expectOne(`${rootUrl}/api/collections/75`);
    expect(request.request.method).toBe('PUT');
    request.flush(new Blob(['{}']));
    expect(row.amountPaid).toBe(110);
  });

  it('ignores focus-out when the collection ID is undefined or its amount is being saved', () => {
    component.editingAmountId = 76;
    component.onAmountEditorFocusOut({
      currentTarget: document.createElement('div'),
      relatedTarget: null
    } as unknown as FocusEvent, item({ collectionId: undefined }));
    expect(component.editingAmountId).toBe(76);

    const row = item({ collectionId: 76, amountPaid: 100 });
    (component as any).savingAmountIds.add(76);
    component.editingAmount = '120';
    component.onAmountEditorFocusOut({
      currentTarget: document.createElement('div'),
      relatedTarget: null
    } as unknown as FocusEvent, row);
    expect(component.editingAmountId).toBe(76);
    http.expectNone(`${rootUrl}/api/collections/76`);
    (component as any).savingAmountIds.delete(76);
  });

  it('does not open amount editing for a collection action that is already pending', () => {
    component.verifyCollection(77);
    component.startAmountEdit(item({ collectionId: 77, amountPaid: 90 }));
    expect(component.editingAmountId).toBeNull();
    http.expectOne(`${rootUrl}/api/collections/77/verify`).flush(new Blob(['{}']));
    flushCollectionLoad([], []);
  });

  it('ignores duplicate save calls while an amount update is pending', () => {
    const row = item({ collectionId: 78, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '125';
    component.editingAmountReason = 'Adjustment';
    component.saveAmount(row);
    component.saveAmount(row);

    const requests = http.match(`${rootUrl}/api/collections/78`);
    expect(requests.length).toBe(1);
    requests[0].flush(new Blob(['{}']));
    expect(row.amountPaid).toBe(125);
    expect(component.isAmountSaving(78)).toBeFalse();
  });

  it('appends new adjustment remarks when an older remark already exists', () => {
    const row = item({ collectionId: 79, amountPaid: 100, remarks: 'Original remark' });
    component.allCollections = [row];
    component.visibleCollections = [row];
    component.startAmountEdit(row);
    component.editingAmount = '125';
    component.editingAmountReason = 'Cash verified again';
    component.saveAmount(row);

    const request = http.expectOne(`${rootUrl}/api/collections/79`);
    expect(request.request.body.remarks).toContain('Original remark | Adjustment: Cash verified again');
    component.editingAmountId = 800;
    request.flush(new Blob(['{}']));

    expect(component.editingAmountId).toBe(800);
    expect(row.remarks).toContain('Original remark | Adjustment: Cash verified again');
    expect(component.isAmountEdited(row)).toBeTrue();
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

  it('reports failures from verify and approve actions', () => {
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
  });

  it('blocks duplicate collection actions while a request is pending', () => {
    component.verifyCollection(84);
    component.approveCollection(84);
    const requests = http.match(`${rootUrl}/api/collections/84/verify`);
    expect(requests.length).toBe(1);
    http.expectNone(`${rootUrl}/api/collections/84/approve`);
    requests[0].flush(new Blob(['{}']));
    flushCollectionLoad([], []);
  });

  it('reports a rejected collection API error and does not reload', () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of('Amount was incorrect'));
    dialog.open.and.returnValue(dialogRef);
    component.rejectCollection(85);

    http.expectOne(`${rootUrl}/api/collections/85/reject`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(toast.error).toHaveBeenCalledWith('Failed to reject collection');
    http.expectNone(req => req.url === `${rootUrl}/api/collections`);
  });

  it('ignores non-string rejection dialog results', () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(123));
    dialog.open.and.returnValue(dialogRef);

    component.rejectCollection(86);

    http.expectNone(`${rootUrl}/api/collections/86/reject`);
  });


  it('maps a customer lookup result and leaves an unmatched customer null', async () => {
    component.ngOnInit();
    const collections = http.expectOne(req => req.url === `${rootUrl}/api/collections`);
    const customers = http.expectOne(req => req.url === `${rootUrl}/api/customers`);
    collections.flush(new Blob([JSON.stringify([
      item({ collectionId: 101, customer: null, customerId: 101 }),
      item({ collectionId: 102, customer: null, customerId: 102 }),
      item({ collectionId: 103, customer: null, customerId: undefined })
    ])]));
    customers.flush(new Blob([JSON.stringify([
      { customerId: 101, fullName: 'Looked Up Customer' }
    ])]));
    await waitForVerification(() => !component.isLoading);

    expect(component.allCollections[0].customer?.fullName).toBe('Looked Up Customer');
    expect(component.allCollections[1].customer).toBeNull();
    expect(component.allCollections[2].customer).toBeNull();
  });

  it('ignores a stale processing exception after a newer request succeeds', async () => {
    component.loadCollections();
    component.loadCollections();

    const collectionRequests = http.match(req => req.url === `${rootUrl}/api/collections`);
    const customerRequests = http.match(req => req.url === `${rootUrl}/api/customers`);
    expect(collectionRequests.length).toBe(2);
    expect(customerRequests.length).toBe(2);

    collectionRequests[1].flush(new Blob([JSON.stringify([
      item({ collectionId: 111, collectionCode: 'LATEST', amountPaid: 10 })
    ])]));
    customerRequests[1].flush(new Blob(['[]']));
    await waitForVerification(() => !component.isLoading);

    collectionRequests[0].flush(new Blob([JSON.stringify({ malformed: true })]));
    customerRequests[0].flush(new Blob(['[]']));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(component.hasError).toBeFalse();
    expect(component.allCollections.map(row => row.collectionCode)).toEqual(['LATEST']);
  });

  it('ignores a stale HTTP error after a newer request has completed', async () => {
    component.loadCollections();
    component.loadCollections();

    const collectionRequests = http.match(req => req.url === `${rootUrl}/api/collections`);
    const customerRequests = http.match(req => req.url === `${rootUrl}/api/customers`);
    collectionRequests[1].flush(new Blob(['[]']));
    customerRequests[1].flush(new Blob(['[]']));
    await waitForVerification(() => !component.isLoading);

    collectionRequests[0].flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(component.hasError).toBeFalse();
    expect(component.errorMessage).toBeNull();
    expect(component.allCollections).toEqual([]);
  });

  it('matches collection code, customer ID and loan ID when optional fields are missing', () => {
    component.allCollections = [
      item({ collectionId: 112, customer: null, collectionCode: undefined, customerId: 112, loan: null, loanId: undefined }),
      item({ collectionId: 113, customer: null, collectionCode: 'COL-113', customerId: undefined, loan: null, loanId: 113 })
    ];

    component.customerFilter = 'col-113';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([113]);

    component.customerFilter = '112';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([112]);

    component.customerFilter = '';
    component.loanFilter = '113';
    component.applyFilters();
    expect(component.filteredCollections.map(row => row.collectionId)).toEqual([113]);

    component.loanFilter = 'no-match';
    component.applyFilters();
    expect(component.filteredCollections).toEqual([]);
  });

  it('reports an unedited record with no identifier and no adjustment remarks', () => {
    expect(component.isAmountEdited(item({
      collectionId: undefined,
      remarks: undefined
    }))).toBeFalse();
    expect(component.isAmountEdited(item({
      collectionId: undefined,
      remarks: 'Adjustment: corrected'
    }))).toBeTrue();
  });

  it('starts an amount editor with an empty value when amountPaid is missing', () => {
    component.startAmountEdit(item({ collectionId: 114, amountPaid: undefined }));
    expect(component.editingAmountId).toBe(114);
    expect(component.editingAmount).toBe('');
  });

  it('detects an empty or non-finite amount as unchanged', () => {
    const row = item({ collectionId: 115, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '';
    expect(component.hasAmountChanged(row)).toBeFalse();
    component.editingAmount = 'not-a-number';
    expect(component.hasAmountChanged(row)).toBeFalse();
    component.editingAmount = '100.00';
    expect(component.hasAmountChanged(row)).toBeFalse();
  });

  it('allows focus to move outside the amount editor without saving when the amount is unchanged', () => {
    const row = item({ collectionId: 116, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '100';
    component.onAmountEditorFocusOut({
      currentTarget: document.createElement('div'),
      relatedTarget: document.createElement('button')
    } as unknown as FocusEvent, row);

    expect(component.editingAmountId).toBeNull();
    http.expectNone(`${rootUrl}/api/collections/116`);
  });

  it('uses a zero previous amount when saving a record with no stored amount', () => {
    const row = item({ collectionId: 117, amountPaid: undefined });
    component.allCollections = [row];
    component.visibleCollections = [row];
    component.startAmountEdit(row);
    component.editingAmount = '15';
    component.editingAmountReason = 'Initial cash entry';
    component.saveAmount(row);

    const request = http.expectOne(`${rootUrl}/api/collections/117`);
    expect(request.request.body.remarks).toContain('amount changed from 0.00 to 15.00');
    request.flush(new Blob(['{}']));
    expect(row.amountPaid).toBe(15);
  });

  it('does not overwrite a different row editor after an amount update fails', () => {
    const row = item({ collectionId: 118, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '125';
    component.editingAmountReason = 'Correction';
    component.saveAmount(row);
    component.editingAmountId = 999;

    http.expectOne(`${rootUrl}/api/collections/118`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.editingAmountId).toBe(999);
    expect(component.amountEditError).toBe('');
    expect(toast.error).toHaveBeenCalledWith('Unable to update amount. Please try again.');
  });

  it('recalculates the cash total with missing and rejected collection values', () => {
    component.allCollections = [
      item({ collectionId: 119, paymentMode: 0, verificationStatus: 0, amountPaid: undefined }),
      item({ collectionId: 120, paymentMode: 0, verificationStatus: undefined, amountPaid: 35 }),
      item({ collectionId: 121, paymentMode: 1, verificationStatus: 0, amountPaid: 500 }),
      item({ collectionId: 122, paymentMode: 0, verificationStatus: 3, amountPaid: 200 })
    ];
    (component as any).updateTotalAmount();

    expect(component.totalAmount).toBe(35);
  });


  it('sets the processing fallback when a current collection payload is not an array', async () => {
    component.loadCollections();

    http.expectOne(req => req.url === `${rootUrl}/api/collections`)
      .flush(new Blob([JSON.stringify({ invalid: true })]));
    http.expectOne(req => req.url === `${rootUrl}/api/customers`)
      .flush(new Blob(['[]']));

    await waitForVerification(() => !component.isLoading);

    expect(component.hasError).toBeTrue();
    expect(component.errorMessage).toBe('Failed to process collection data. Please retry.');
    expect(component.allCollections).toEqual([]);
    expect(component.totalAmount).toBe(0);
  });


  it('ignores a malformed collection payload from a stale request', async () => {
    component.loadCollections();
    component.loadCollections();

    const collectionRequests = http.match(req => req.url === `${rootUrl}/api/collections`);
    const customerRequests = http.match(req => req.url === `${rootUrl}/api/customers`);
    collectionRequests[1].flush(new Blob(['[]']));
    customerRequests[1].flush(new Blob(['[]']));
    await waitForVerification(() => !component.isLoading);

    collectionRequests[0].flush(new Blob([JSON.stringify({ invalid: true })]));
    customerRequests[0].flush(new Blob(['[]']));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(component.hasError).toBeFalse();
    expect(component.allCollections).toEqual([]);
  });

  it('does nothing on scroll once every filtered row is already visible', () => {
    component.allCollections = [item({ collectionId: 130 })];
    component.applyFilters();
    expect(component.hasMoreRecords).toBeFalse();

    component.onTableScroll({
      target: { scrollHeight: 100, scrollTop: 100, clientHeight: 100 }
    } as unknown as Event);

    expect(component.visibleCount).toBe(component.initialLoadSize);
  });

  it('keeps amount editing active when focus moves to a child inside the editor', () => {
    const row = item({ collectionId: 131, amountPaid: 100 });
    component.startAmountEdit(row);
    const editor = document.createElement('div');
    const child = document.createElement('input');
    editor.appendChild(child);

    component.onAmountEditorFocusOut({
      currentTarget: editor,
      relatedTarget: child
    } as unknown as FocusEvent, row);

    expect(component.editingAmountId).toBe(131);
  });

  it('returns false when the entered amount is unchanged or invalid', () => {
    const row = item({ collectionId: 132, amountPaid: 100 });
    component.startAmountEdit(row);

    component.editingAmount = '100.00';
    expect(component.hasAmountChanged(row)).toBeFalse();

    component.editingAmount = '';
    expect(component.hasAmountChanged(row)).toBeFalse();

    component.editingAmount = 'not-a-number';
    expect(component.hasAmountChanged(row)).toBeFalse();

    component.editingAmount = '101';
    expect(component.hasAmountChanged(row)).toBeTrue();
  });

  it('retains the current editor value and error message when its update fails', () => {
    const row = item({ collectionId: 133, amountPaid: 100 });
    component.startAmountEdit(row);
    component.editingAmount = '125';
    component.editingAmountReason = 'Cash correction';
    component.saveAmount(row);

    http.expectOne(`${rootUrl}/api/collections/133`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.editingAmountId).toBe(133);
    expect(component.amountEditError).toBe('Could not save. Your entered value is still here; try leaving the cell again.');
    expect(component.isAmountSaving(133)).toBeFalse();
  });

});

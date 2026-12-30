import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { CollectionRouteComponent } from './collection-route.component';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { AuthService } from '../../../core/services/auth.service';
import { TableLayoutService } from '../../../core/services/table-layout.service';
import { ToastService } from '../../../core/services/toast.service';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for asynchronous component state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('CollectionRouteComponent', () => {
  let http: HttpTestingController;
  let fixture: ReturnType<typeof TestBed.createComponent<CollectionRouteComponent>>;
  let component: CollectionRouteComponent;
  let auth: { currentUser: jasmine.Spy };
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  const rootUrl = 'https://api.example.test';

  function createFixture(user: { branchId?: number | null } = { branchId: 7 }): void {
    auth.currentUser.and.returnValue(user);
    fixture = TestBed.createComponent(CollectionRouteComponent);
    component = fixture.componentInstance;
    (component as unknown as { dialog: MatDialog }).dialog = dialog;
  }

  async function loadRouteData(
    loans: unknown[],
    collections: unknown[],
    customers: unknown[]
  ): Promise<void> {
    fixture.detectChanges();

    const loanRequest = http.expectOne(req =>
      req.url === `${rootUrl}/api/loans` && req.params.get('isClosed') === 'false'
    );
    const collectionRequest = http.expectOne(req => req.url === `${rootUrl}/api/collections`);
    const customerRequest = http.expectOne(req => req.url === `${rootUrl}/api/customers`);

    expect(collectionRequest.request.params.has('date')).toBeTrue();
    expect(collectionRequest.request.params.get('branchId')).toBe('7');
    expect(customerRequest.request.params.get('branchId')).toBe('7');

    loanRequest.flush(new Blob([JSON.stringify(loans)]));
    collectionRequest.flush(new Blob([JSON.stringify(collections)]));
    customerRequest.flush(new Blob([JSON.stringify(customers)]));
    fixture.detectChanges();
    await waitFor(() => !component.isLoading || component.hasError);
  }

  beforeEach(() => {
    auth = { currentUser: jasmine.createSpy('currentUser').and.returnValue({ branchId: 7 }) };
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [CollectionRouteComponent],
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
    http = TestBed.inject(HttpTestingController);
    spyOn(TestBed.inject(TableLayoutService), 'loadFromServer').and.returnValue(of(null));
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  it('loads only open loans in the current branch that have not already been collected', async () => {
    createFixture();
    await loadRouteData(
      [
        { loanId: 101, loanNumber: 'LN-101', customerId: 10, isClosed: false, loanAmount: 10000, balanceAmount: 250, dailyDueAmount: 100.25 },
        { loanId: 102, loanNumber: 'LN-102', customerId: 20, isClosed: false, balanceAmount: 150, dailyDueAmount: 50 },
        { loanId: 103, loanNumber: 'LN-103', customerId: 10, isClosed: false, balanceAmount: 100, dailyDueAmount: 49.75 },
        { loanId: 104, loanNumber: 'LN-104', customerId: 30, isClosed: false, balanceAmount: 80, dailyDueAmount: 25 },
        { loanId: 105, loanNumber: 'LN-105', customerId: 10, isClosed: true, balanceAmount: 20, dailyDueAmount: 10 }
      ],
      [
        { loanId: 102, verificationStatus: 1 },
        { loanId: 103, verificationStatus: 3 }
      ],
      [
        { customerId: 10, fullName: 'Asha Customer' },
        { customerId: 20, fullName: 'Bala Customer' }
      ]
    );

    expect(component.activeLoans.map(loan => loan.loanId)).toEqual([101, 103]);
    expect(component.filteredRows.map(row => row.loanId)).toEqual([101, 103]);
    expect(component.filteredRows[0].customerName).toBe('Asha Customer');
    expect(component.dailyTargetTotal).toBe(150);
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeFalse();
  });

  it('filters precomputed rows by loan number, loan ID, customer name and customer ID and resets viewport scroll', async () => {
    createFixture();
    await loadRouteData(
      [
        { loanId: 101, loanNumber: 'LN-101', customerId: 10, isClosed: false, dailyDueAmount: 100, customer: { fullName: 'Asha Customer' } },
        { loanId: 202, loanNumber: 'LN-202', customerId: 20, isClosed: false, dailyDueAmount: 250, customer: { fullName: 'Bala Trader' } }
      ],
      [],
      [
        { customerId: 10, fullName: 'Asha Customer' },
        { customerId: 20, fullName: 'Bala Trader' }
      ]
    );

    const scrollToIndex = jasmine.createSpy('scrollToIndex');
    (component as unknown as { viewport: { scrollToIndex: jasmine.Spy } }).viewport = { scrollToIndex };

    component.setLoanFilter('ln-101');
    expect(component.filteredRows.map(r => r.loanId)).toEqual([101]);
    expect(component.dailyTargetTotal).toBe(100);
    expect(scrollToIndex).toHaveBeenCalledWith(0);

    component.setLoanFilter('202');
    expect(component.filteredRows.map(r => r.loanId)).toEqual([202]);
    expect(component.dailyTargetTotal).toBe(250);

    component.setLoanFilter('');
    component.setCustomerFilter('  asha  ');
    expect(component.filteredRows.map(r => r.loanId)).toEqual([101]);

    component.setCustomerFilter('20');
    expect(component.filteredRows.map(r => r.loanId)).toEqual([202]);

    component.setCustomerFilter('no-match');
    expect(component.filteredRows).toEqual([]);
    expect(component.dailyTargetTotal).toBe(0);

    component.setCustomerFilter('   ');
    expect(component.filteredRows).toBe(component.allRows);
    expect(component.dailyTargetTotal).toBe(350);
  });

  it('includes all customer branches when the signed-in user has no branch assigned', async () => {
    createFixture({ branchId: null });
    fixture.detectChanges();

    const loanRequest = http.expectOne(req => req.url === `${rootUrl}/api/loans`);
    const collectionRequest = http.expectOne(req => req.url === `${rootUrl}/api/collections`);
    const customerRequest = http.expectOne(req => req.url === `${rootUrl}/api/customers`);
    expect(collectionRequest.request.params.has('branchId')).toBeFalse();
    expect(customerRequest.request.params.has('branchId')).toBeFalse();

    loanRequest.flush(new Blob([JSON.stringify([
      { loanId: 1, customerId: 99, isClosed: false, dailyDueAmount: 75 }
    ])]));
    collectionRequest.flush(new Blob(['[]']));
    customerRequest.flush(new Blob([JSON.stringify([{ customerId: 99, fullName: 'Unassigned Branch Customer' }])]));

    await waitFor(() => !component.isLoading);
    expect(component.filteredRows).toHaveSize(1);
    expect(component.filteredRows[0].loanNumber).toBe('LN-1');
  });

  it('opens loan and customer drawers on normal clicks and preserves modifier clicks', () => {
    createFixture();
    const openLoan = spyOn(component.entityDrawer, 'openLoan');
    const openCustomer = spyOn(component.entityDrawer, 'openCustomer');
    const normal = { metaKey: false, ctrlKey: false, shiftKey: false, button: 0, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openLoanDrawer(7, normal);
    component.openCustomerDrawer(8, normal);
    expect(normal.preventDefault).toHaveBeenCalledTimes(2);
    expect(openLoan).toHaveBeenCalledWith(7);
    expect(openCustomer).toHaveBeenCalledWith(8);

    const meta = { metaKey: true, ctrlKey: false, shiftKey: false, button: 0, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openLoanDrawer(9, meta);
    component.openCustomerDrawer(10, meta);
    expect(meta.preventDefault).not.toHaveBeenCalled();
  });

  it('shows a retryable error state when one of the route requests fails', () => {
    createFixture();
    fixture.detectChanges();

    http.expectOne(req => req.url === `${rootUrl}/api/loans`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeTrue();
    expect(component.errorMessage).toBe('Unable to load today’s collection route. Please retry.');
    expect(component.activeLoans).toEqual([]);
    expect(component.filteredRows).toEqual([]);
    expect(component.dailyTargetTotal).toBe(0);
  });

  it('shows the processing-error fallback when customer payload data is not an array', async () => {
    createFixture({ branchId: null });
    fixture.detectChanges();

    http.expectOne(req => req.url === `${rootUrl}/api/loans`).flush(new Blob([JSON.stringify([
      { loanId: 91, customerId: 999, isClosed: false }
    ])]));
    http.expectOne(req => req.url === `${rootUrl}/api/collections`).flush(new Blob(['[]']));
    http.expectOne(req => req.url === `${rootUrl}/api/customers`).flush(new Blob([JSON.stringify({ customerId: 999 })]));

    await waitFor(() => component.hasError);

    expect(component.isLoading).toBeFalse();
    expect(component.errorMessage).toBe('Unable to process today’s collection route. Please retry.');
    expect(component.activeLoans).toEqual([]);
    expect(component.allRows).toEqual([]);
  });

  it('keeps loans without a matching customer and excludes collected, closed or unidentified loans', async () => {
    createFixture({ branchId: null });
    fixture.detectChanges();

    http.expectOne(req => req.url === `${rootUrl}/api/loans`).flush(new Blob([JSON.stringify([
      { loanId: 92, customerId: 92, isClosed: false },
      { loanId: 93, customerId: null, isClosed: false },
      { loanId: 94, customerId: 94, isClosed: false },
      { loanId: 95, customerId: 95, isClosed: true },
      { customerId: 96, isClosed: false }
    ])]));
    http.expectOne(req => req.url === `${rootUrl}/api/collections`).flush(new Blob([JSON.stringify([
      { loanId: 92, verificationStatus: 0 },
      { loanId: 94, verificationStatus: 3 },
      { verificationStatus: 0 }
    ])]));
    http.expectOne(req => req.url === `${rootUrl}/api/customers`).flush(new Blob([JSON.stringify([
      { customerId: 92, fullName: 'Mapped Customer' }
    ])]));

    await waitFor(() => !component.isLoading);

    expect(component.activeLoans.map(loan => loan.loanId)).toEqual([93, 94]);
    expect(component.filteredRows[0].customerName).toBe('Customer unavailable');
    expect(component.filteredRows[1].customerName).toBe('Customer #94');
    expect(component.trackByRow(0, component.filteredRows[0])).toBe(93);
  });

  it('opens collection entry and reloads after a successful collection', async () => {
    createFixture();
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);
    const loan = { loanId: 18, loanNumber: 'LN-018' } as never;

    await component.openCollectDialog(loan);

    expect(dialog.open).toHaveBeenCalledWith(jasmine.any(Function), jasmine.objectContaining({
      width: '500px',
      data: loan,
      disableClose: true
    }));
    const loansRequest = http.expectOne(req => req.url === `${rootUrl}/api/loans`);
    const collectionsRequest = http.expectOne(req => req.url === `${rootUrl}/api/collections`);
    const customersRequest = http.expectOne(req => req.url === `${rootUrl}/api/customers`);
    loansRequest.flush(new Blob(['[]']));
    collectionsRequest.flush(new Blob(['[]']));
    customersRequest.flush(new Blob(['[]']));
    await waitFor(() => !component.isLoading);
  });

  it('does not reload collection data when collection entry is cancelled', async () => {
    createFixture();
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(false));
    dialog.open.and.returnValue(dialogRef);

    await component.openCollectDialog({ loanId: 19 } as never);

    expect(dialog.open).toHaveBeenCalled();
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);
    http.expectNone(req => req.url === `${rootUrl}/api/collections`);
    http.expectNone(req => req.url === `${rootUrl}/api/customers`);
  });

  it('handles filter input DOM events via typed handlers', async () => {
    createFixture();
    await loadRouteData(
      [{ loanId: 7, loanNumber: 'LN-007', customerId: 70, isClosed: false, customer: { fullName: 'Bond' } }],
      [],
      [{ customerId: 70, fullName: 'Bond' }]
    );

    component.onLoanFilterInput({ target: { value: '007' } } as unknown as Event);
    expect(component.loanFilter).toBe('007');
    expect(component.filteredRows).toHaveSize(1);

    component.onCustomerFilterInput({ target: { value: 'missing' } } as unknown as Event);
    expect(component.customerFilter).toBe('missing');
    expect(component.filteredRows).toEqual([]);
  });

  it('excludes loans without a branch customer match when a branch is assigned', async () => {
    createFixture({ branchId: 7 });
    fixture.detectChanges();

    http.expectOne(req => req.url === `${rootUrl}/api/loans`).flush(new Blob([JSON.stringify([
      { loanId: 1, customerId: undefined, isClosed: false },
      { loanId: 2, customerId: 10, isClosed: false }
    ])]));
    http.expectOne(req => req.url === `${rootUrl}/api/collections`).flush(new Blob(['[]']));
    http.expectOne(req => req.url === `${rootUrl}/api/customers`).flush(new Blob([JSON.stringify([
      { customerId: 10, fullName: 'Branch Customer' }
    ])]));

    await waitFor(() => !component.isLoading);

    expect(component.activeLoans.map(loan => loan.loanId)).toEqual([2]);
  });

  it('updates inline collected amounts, live status pills, totals, and fill/clear helpers', async () => {
    createFixture();
    await loadRouteData(
      [
        { loanId: 10, loanNumber: 'LN-010', customerId: 1, isClosed: false, balanceAmount: 1000, dailyDueAmount: 500 },
        { loanId: 11, loanNumber: 'LN-011', customerId: 2, isClosed: false, balanceAmount: 300, dailyDueAmount: 500 }
      ],
      [],
      [
        { customerId: 1, fullName: 'Arun' },
        { customerId: 2, fullName: 'Meena' }
      ]
    );

    expect(component.filteredRows.every(r => r.statusLabel === 'Pending')).toBeTrue();
    component.onCollectedAmountInput(component.filteredRows[0], { target: { value: '300' } } as unknown as Event);
    expect(component.filteredRows[0].statusLabel).toBe('Partial');
    expect(component.totalCollected).toBe(300);
    expect(component.pendingSaveCount).toBe(1);

    component.setCollectedAmount(10, 500);
    expect(component.filteredRows[0].statusLabel).toBe('Paid');
    expect(component.totalCollected).toBe(500);

    component.setCollectedAmount(11, 400);
    expect(component.filteredRows[1].isInvalidAmount).toBeTrue();
    expect(component.hasInvalidAmounts).toBeTrue();

    component.fillAllDue();
    expect(component.filteredRows[1].collectedAmount).toBe(300);
    expect(component.hasInvalidAmounts).toBeFalse();
    expect(component.totalCollected).toBe(800);

    component.clearAllAmounts();
    expect(component.totalCollected).toBe(0);
    expect(component.pendingSaveCount).toBe(0);
  });

  it('submits entered inline amounts in batch and reloads the route', async () => {
    createFixture();
    await loadRouteData(
      [
        { loanId: 10, loanNumber: 'LN-010', customerId: 1, isClosed: false, balanceAmount: 1000, dailyDueAmount: 500 },
        { loanId: 11, loanNumber: 'LN-011', customerId: 2, isClosed: false, balanceAmount: 1000, dailyDueAmount: 500 }
      ],
      [],
      [
        { customerId: 1, fullName: 'Arun' },
        { customerId: 2, fullName: 'Meena' }
      ]
    );

    component.saveCollectedBatch();
    expect(toast.error).toHaveBeenCalledWith('Enter an amount for at least one loan before saving.');

    component.setCollectedAmount(10, 500);
    component.saveCollectedBatch();

    const postReq = http.expectOne(`${rootUrl}/api/collections`);
    expect(postReq.request.method).toBe('POST');
    expect(postReq.request.body.loanId).toBe(10);
    expect(postReq.request.body.amountPaid).toBe(500);
    expect(postReq.request.body.paymentMode).toBe('Cash');
    expect(postReq.request.body.entryType).toBe('Payment');
    postReq.flush({});

    expect(toast.success).toHaveBeenCalledWith('Saved 1 collection.');
    http.expectOne(req => req.url === `${rootUrl}/api/loans`).flush(new Blob(['[]']));
    http.expectOne(req => req.url === `${rootUrl}/api/collections`).flush(new Blob(['[]']));
    http.expectOne(req => req.url === `${rootUrl}/api/customers`).flush(new Blob(['[]']));
    await waitFor(() => !component.isLoading);
    expect(component.pendingSaveCount).toBe(0);
  });
});

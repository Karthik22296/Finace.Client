import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from '@angular/router';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatDialog } from '@angular/material/dialog';
import { Subject, of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { LoansListComponent } from './loans-list.component';

async function waitForLoans(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Loan list state did not settle.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('LoansListComponent', () => {
  let fixture: ComponentFixture<LoansListComponent>;
  let component: LoansListComponent;
  let http: HttpTestingController;
  let router: Router;
  let routeParams: Subject<ParamMap>;
  let dialog: jasmine.SpyObj<MatDialog>;
  const rootUrl = 'https://api.example.test';

  const sampleLoans = [
    {
      loanId: 1,
      loanNumber: 'LN-001',
      customerId: 10,
      customerName: 'Asha Kumar',
      loanAmount: 10000,
      totalCollected: 4200,
      balanceAmount: 5800,
      dailyDueAmount: 100,
      startDate: '2026-05-01T00:00:00Z',
      expectedEndDate: '2026-08-09T00:00:00Z',
      daysElapsed: 42,
      tenureDays: 100,
      status: 'Green',
      isClosed: false
    },
    {
      loanId: 2,
      loanNumber: 'LN-002',
      customerId: 11,
      customer: { customerId: 11, fullName: 'Bala Ravi' },
      loanAmount: 20000,
      totalCollected: 20000,
      balanceAmount: 0,
      dailyDueAmount: 200,
      startDate: '2026-01-01T00:00:00Z',
      expectedEndDate: '2026-04-11T00:00:00Z',
      daysElapsed: 100,
      tenureDays: 100,
      status: 'Red',
      isClosed: true
    },
    {
      loanId: 3,
      loanNumber: 'LN-003',
      customerId: 12,
      customerName: 'Chitra Devi',
      loanAmount: 15000,
      totalCollected: 1000,
      balanceAmount: 14000,
      dailyDueAmount: 150,
      status: 'Red',
      isClosed: false
    },
    {
      loanId: 4,
      loanNumber: 'LN-004',
      customerId: null,
      loanAmount: 5000,
      totalCollected: 1500,
      balanceAmount: 3500,
      dailyDueAmount: 50,
      status: 'Yellow',
      isClosed: false
    }
  ];

  beforeEach(() => {
    routeParams = new Subject<ParamMap>();
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [LoansListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: routeParams.asObservable(),
            snapshot: { queryParamMap: convertToParamMap({}) }
          }
        },
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialog, useValue: dialog }
      ]
    }).overrideComponent(LoansListComponent, {
      set: { providers: [{ provide: MatDialog, useValue: dialog }] }
    });

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(LoansListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  async function flushLoans(loans: unknown[] = sampleLoans, expectedCustomerId?: number): Promise<void> {
    const pagedReq = http.expectOne(r =>
      r.url === `${rootUrl}/api/loans/paged` &&
      (expectedCustomerId === undefined
        ? !r.params.has('customerId')
        : r.params.get('customerId') === String(expectedCustomerId))
    );
    pagedReq.flush('not found', { status: 404, statusText: 'Not Found' });
    const req = http.expectOne(r =>
      r.url === `${rootUrl}/api/loans` &&
      (expectedCustomerId === undefined
        ? !r.params.has('customerId')
        : r.params.get('customerId') === String(expectedCustomerId))
    );
    req.flush(new Blob([JSON.stringify(loans)]));
    await waitForLoans(() => !component.isLoading());
    fixture.detectChanges();
  }

  it('loads loans without calling customers API and maps LoanRowVM', async () => {
    routeParams.next(convertToParamMap({}));
    await flushLoans();

    http.expectNone(`${rootUrl}/api/customers`);
    expect(component.isLoading()).toBeFalse();
    expect(component.hasError()).toBeFalse();
    expect(component.allRows()).toHaveSize(4);

    const [first, second, third, fourth] = component.allRows();
    expect(first.customerName).toBe('Asha Kumar');
    expect(first.statusLabel).toBe('Green');
    expect(first.statusTone).toBe('green');
    expect(first.dayProgress).toBe('Day 42/100');

    expect(second.customerName).toBe('Bala Ravi');
    expect(second.statusLabel).toBe('Closed');
    expect(second.statusTone).toBe('closed');

    expect(third.statusLabel).toBe('Red');
    expect(third.statusTone).toBe('red');
    expect(third.dayProgress).toBe('');

    expect(fourth.customerName).toBe('N/A');
    expect(fourth.statusLabel).toBe('Yellow');
    expect(fourth.statusTone).toBe('yellow');
  });

  it('shows skeleton loader while waiting for initial API response', () => {
    routeParams.next(convertToParamMap({}));
    expect(component.isLoading()).toBeTrue();
    const skeleton = fixture.nativeElement.querySelector('app-skeleton-table');
    expect(skeleton).not.toBeNull();
    http.expectOne(`${rootUrl}/api/loans/paged?page=1&pageSize=100`).flush({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 100,
      hasMore: false
    });
  });

  it('filters by customerId query param and ignores duplicate or invalid values', async () => {
    routeParams.next(convertToParamMap({ customerId: '10' }));
    await flushLoans([sampleLoans[0]], 10);
    expect(component.customerIdFilter()).toBe(10);

    routeParams.next(convertToParamMap({ customerId: '10' }));
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);

    routeParams.next(convertToParamMap({ customerId: '0' }));
    await flushLoans(sampleLoans);
    expect(component.customerIdFilter()).toBeNull();

    routeParams.next(convertToParamMap({ customerId: 'invalid' }));
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);
  });

  it('filters rows by loan number, customer name, and status and updates outstanding total', async () => {
    routeParams.next(convertToParamMap({}));
    await flushLoans();

    component.loanNumberFilter.set('ln-001');
    expect(component.filteredRows().map(row => row.loanId)).toEqual([1]);

    component.resetFilters();
    component.customerNameFilter.set('chitra');
    expect(component.filteredRows().map(row => row.loanId)).toEqual([3]);

    component.resetFilters();
    component.statusFilter.set('Red');
    expect(component.filteredRows().map(row => row.loanId)).toEqual([3]);

    component.resetFilters();
    component.statusFilter.set('Active');
    expect(component.filteredRows().map(row => row.loanId)).toEqual([1, 3, 4]);
    expect(component.totalOutstandingFormatted()).toBe('₹23,300');

    component.resetFilters();
    component.statusFilter.set('Closed');
    expect(component.filteredRows().map(row => row.loanId)).toEqual([2]);
  });

  it('toggles sort direction across numeric and string columns', async () => {
    routeParams.next(convertToParamMap({}));
    await flushLoans();

    component.toggleSort('balance');
    expect(component.sortDir()).toBe('asc');
    expect(component.filteredRows()[0].loanId).toBe(2);

    component.toggleSort('balance');
    expect(component.sortDir()).toBe('desc');
    expect(component.filteredRows()[0].loanId).toBe(3);

    component.toggleSort('customerName');
    expect(component.sortKey()).toBe('customerName');
    expect(component.sortDir()).toBe('asc');
    expect(component.filteredRows()[0].customerName).toBe('Asha Kumar');
  });

  it('sets a recoverable error state when the loans request fails', () => {
    routeParams.next(convertToParamMap({}));
    http.expectOne(`${rootUrl}/api/loans/paged?page=1&pageSize=100`).flush({ message: 'Database unavailable' }, {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.isLoading()).toBeFalse();
    expect(component.hasError()).toBeTrue();
    expect(component.errorMessage()).toBe('Database unavailable');
  });

  it('loads paged loans lazily on scroll and deduplicates appended pages', () => {
    routeParams.next(convertToParamMap({}));
    http.expectOne(`${rootUrl}/api/loans/paged?page=1&pageSize=100`).flush({
      items: [sampleLoans[0], sampleLoans[1]],
      totalCount: 150,
      page: 1,
      pageSize: 100,
      hasMore: true
    });

    expect(component.usingPagedEndpoint()).toBeTrue();
    expect(component.totalCount()).toBe(150);
    expect(component.allRows().map(row => row.loanId)).toEqual([1, 2]);

    component.loanNumberFilter.set('LN-001');
    component.onViewportScroll(0);
    http.expectNone(`${rootUrl}/api/loans/paged?page=2&pageSize=100`);

    component.loanNumberFilter.set('');
    component.onViewportScroll(0);
    expect(component.isLoadingMore()).toBeTrue();

    http.expectOne(`${rootUrl}/api/loans/paged?page=2&pageSize=100`).flush({
      items: [sampleLoans[1], sampleLoans[2]],
      totalCount: 150,
      page: 2,
      pageSize: 100,
      hasMore: false
    });

    expect(component.isLoadingMore()).toBeFalse();
    expect(component.currentPage()).toBe(2);
    expect(component.hasMore()).toBeFalse();
    expect(component.allRows().map(row => row.loanId)).toEqual([1, 2, 3]);
  });

  it('clears the customer filter by navigating to /loans', () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.clearCustomerFilter();
    expect(navigate).toHaveBeenCalledWith(['/loans']);
  });

  it('forwards branchId query param to /api/loans/paged and clears it via clearBranchFilter', () => {
    routeParams.next(convertToParamMap({ branchId: '4' }));
    const req = http.expectOne(r =>
      r.url === `${rootUrl}/api/loans/paged` &&
      r.params.get('branchId') === '4'
    );
    req.flush({
      items: [sampleLoans[0]],
      totalCount: 1,
      page: 1,
      pageSize: 100,
      hasMore: false
    });

    expect(component.branchIdFilter()).toBe(4);

    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.clearBranchFilter();
    expect(navigate).toHaveBeenCalledWith(['/loans'], {
      queryParams: { branchId: null },
      queryParamsHandling: 'merge'
    });
  });

  it('opens the loan-create dialog and reloads only when saved', async () => {
    routeParams.next(convertToParamMap({}));
    await flushLoans();

    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    await component.openCreateLoanDialog();
    expect(dialog.open).toHaveBeenCalled();
    await flushLoans([]);

    dialogRef.afterClosed.and.returnValue(of(false));
    await component.openCreateLoanDialog();
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);
  });

  it('opens loan and customer drawers on normal clicks and preserves modifier clicks', () => {
    const openLoan = spyOn(component.entityDrawer, 'openLoan');
    const openCustomer = spyOn(component.entityDrawer, 'openCustomer');

    const normal = { metaKey: false, ctrlKey: false, shiftKey: false, button: 0, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openLoanDrawer(5, normal);
    component.openCustomerDrawer(8, normal);
    expect(normal.preventDefault).toHaveBeenCalledTimes(2);
    expect(openLoan).toHaveBeenCalledWith(5);
    expect(openCustomer).toHaveBeenCalledWith(8);

    const ctrlClick = { metaKey: false, ctrlKey: true, shiftKey: false, button: 0, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openLoanDrawer(6, ctrlClick);
    component.openCustomerDrawer(9, ctrlClick);
    expect(ctrlClick.preventDefault).not.toHaveBeenCalled();
    expect(openLoan).toHaveBeenCalledTimes(1);
    expect(openCustomer).toHaveBeenCalledTimes(1);
  });

  it('handles numeric statuses, missing/invalid dates, filter inputs, all sort keys, and trackByLoanId', async () => {
    routeParams.next(convertToParamMap({}));
    await flushLoans([
      { loanId: 10, loanNumber: 'LN-10', customerName: 'Zoe', loanAmount: 1000, totalCollected: 100, balanceAmount: 900, dailyDueAmount: 10, startDate: 'bad-date', expectedEndDate: undefined, status: 0, isClosed: false },
      { loanId: 11, loanNumber: 'LN-11', customerName: 'Amy', loanAmount: 2000, totalCollected: 200, balanceAmount: 1800, dailyDueAmount: 20, startDate: '2026-01-01T00:00:00Z', expectedEndDate: '2026-04-01T00:00:00Z', status: 1, isClosed: false },
      { loanId: 12, loanNumber: 'LN-12', customerName: 'Ben', loanAmount: 3000, totalCollected: 300, balanceAmount: 2700, dailyDueAmount: 30, status: 2, isClosed: false },
      { loanId: 13, loanNumber: 'LN-13', customerName: 'Cal', loanAmount: 4000, totalCollected: 400, balanceAmount: 3600, dailyDueAmount: 40, status: 'closed', isClosed: false },
      { loanId: 14, loanNumber: 'LN-14', customerName: 'Dan', loanAmount: 5000, totalCollected: 500, balanceAmount: 4500, dailyDueAmount: 50, status: 'unknown', isClosed: false }
    ]);

    const rows = component.allRows();
    expect(rows[0].statusLabel).toBe('Green');
    expect(rows[0].startDate).toBe('—');
    expect(rows[1].statusLabel).toBe('Yellow');
    expect(rows[2].statusLabel).toBe('Red');
    expect(rows[3].statusLabel).toBe('Closed');
    expect(rows[4].statusLabel).toBe('Active');
    expect(component.trackByLoanId(0, rows[0])).toBe(10);
    expect(component.trackByLoanId(3, { ...rows[0], loanId: 0 })).toBe(3);

    component.onTextFilterInput('loanNumberFilter', { target: { value: 'LN-11' } } as unknown as Event);
    expect(component.filteredRows()).toHaveSize(1);
    component.onStatusFilterInput({ target: { value: 'Any' } } as unknown as Event);
    expect(component.statusFilter()).toBe('');

    component.onStatusFilterSelected({ option: { value: 'Red' } } as MatAutocompleteSelectedEvent);
    expect(component.statusFilter()).toBe('Red');
    component.onStatusFilterSelected({ option: { value: 'Any' } } as MatAutocompleteSelectedEvent);
    expect(component.statusFilter()).toBe('');
    component.resetFilters();

    for (const key of ['principal', 'collected', 'dailyDue', 'startDate', 'endDate', 'statusLabel', 'loanNumber'] as const) {
      component.toggleSort(key);
      expect(component.sortKey()).toBe(key);
    }
  });
});

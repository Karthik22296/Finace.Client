import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from '@angular/router';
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
    expect(component.allRows().length).toBe(4);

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

  it('shows loading state while waiting for API response', () => {
    routeParams.next(convertToParamMap({}));
    expect(component.isLoading()).toBeTrue();
    const shade = fixture.nativeElement.querySelector('.loading-shade');
    expect(shade).not.toBeNull();
    http.expectOne(`${rootUrl}/api/loans`).flush(new Blob(['[]']));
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
    http.expectOne(`${rootUrl}/api/loans`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.isLoading()).toBeFalse();
    expect(component.hasError()).toBeTrue();
    expect(component.errorMessage()).toBe('Failed to load loan records. Please verify your connection.');
  });

  it('clears the customer filter by navigating to /loans', () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.clearCustomerFilter();
    expect(navigate).toHaveBeenCalledWith(['/loans']);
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
});

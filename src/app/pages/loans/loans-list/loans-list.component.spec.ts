import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from '@angular/router';
import { Location } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { Subject, of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Customer } from '../../../../api/models/customer';
import { Loan } from '../../../../api/models/loan';
import { LoansListComponent } from './loans-list.component';

async function waitForLoans(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error('Loan list state did not settle.');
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
  let location: jasmine.SpyObj<Location>;
  const rootUrl = 'https://api.example.test';

  const customers: Customer[] = [
    { customerId: 10, fullName: 'Asha Kumar' } as Customer,
    { customerId: 11, fullName: 'Bala Ravi' } as Customer
  ];

  function createLoans(): Loan[] {
    return [
      { loanId: 1, loanNumber: 'LN-001', customerId: 10, loanAmount: 10000, isClosed: false } as Loan,
      { loanId: 2, loanNumber: 'LN-002', customerId: 11, loanAmount: 20000, isClosed: true,
        customer: { customerId: 11, fullName: 'Existing Customer' } as Customer } as Loan,
      { loanId: 3, loanNumber: 'LN-003', customerId: 99, loanAmount: 30000, isClosed: false } as Loan
    ];
  }

  beforeEach(() => {
    routeParams = new Subject<ParamMap>();
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    TestBed.configureTestingModule({
      imports: [LoansListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: routeParams.asObservable(), snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialog, useValue: dialog },
        { provide: Location, useValue: location }
      ]
    });
    TestBed.overrideComponent(LoansListComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(LoansListComponent);
    component = fixture.componentInstance;
    (component as any).dialog = dialog;
    fixture.detectChanges();
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  async function flushLoad(loans: Loan[] = createLoans(), customerRecords: Customer[] = customers, expectedCustomerId?: number): Promise<void> {
    const loanRequest = http.expectOne(req =>
      req.url === `${rootUrl}/api/loans` && (expectedCustomerId === undefined
        ? !req.params.has('customerId')
        : req.params.get('customerId') === String(expectedCustomerId))
    );
    const customerRequest = http.expectOne(`${rootUrl}/api/customers`);
    loanRequest.flush(new Blob([JSON.stringify(loans)]));
    customerRequest.flush(new Blob([JSON.stringify(customerRecords)]));
    await waitForLoans(() => !component.isLoading);
  }

  it('loads loans and attaches customer records from the customer response', async () => {
    routeParams.next(convertToParamMap({}));
    await flushLoad();

    expect(component.dataSource.data.length).toBe(3);
    expect(component.dataSource.data[0].customer?.fullName).toBe('Asha Kumar');
    expect(component.dataSource.data[1].customer?.fullName).toBe('Existing Customer');
    expect(component.dataSource.data[2].customer).toBeNull();
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeFalse();
  });

  it('filters by a customer ID from the query string and avoids duplicate reloads', async () => {
    routeParams.next(convertToParamMap({ customerId: '10' }));
    await flushLoad(createLoans().filter(loan => loan.customerId === 10), customers, 10);
    expect(component.customerIdFilter).toBe(10);
    expect(component.dataSource.data.map(loan => loan.customerId)).toEqual([10]);

    routeParams.next(convertToParamMap({ customerId: '10' }));
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);
    http.expectNone(`${rootUrl}/api/customers`);
  });

  it('clears invalid, missing, zero and negative customer query filters', async () => {
    routeParams.next(convertToParamMap({ customerId: 'not-a-number' }));
    await flushLoad();
    expect(component.customerIdFilter).toBeNull();

    routeParams.next(convertToParamMap({ customerId: '0' }));
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);

    routeParams.next(convertToParamMap({ customerId: '-5' }));
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);

    routeParams.next(convertToParamMap({}));
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);
    expect(component.customerIdFilter).toBeNull();
  });

  it('reloads when the selected customer changes to a different positive ID', async () => {
    routeParams.next(convertToParamMap({ customerId: '10' }));
    await flushLoad([createLoans()[0]], customers, 10);

    routeParams.next(convertToParamMap({ customerId: '11' }));
    await flushLoad([createLoans()[1]], customers, 11);
    expect(component.customerIdFilter).toBe(11);
    expect(component.dataSource.data[0].customer?.fullName).toBe('Existing Customer');
  });

  it('applies the multi-column search predicate and sorting accessors', () => {
    const loans = createLoans();
    component.dataSource.data = loans;

    component.dataSource.filter = JSON.stringify({ loanNumber: 'ln-00', customerName: '' });
    expect(component.dataSource.filteredData.length).toBe(3);

    component.dataSource.filter = JSON.stringify({ loanNumber: 'ln-002', customerName: 'existing' });
    expect(component.dataSource.filteredData.map(loan => loan.loanId)).toEqual([2]);

    component.dataSource.filter = JSON.stringify({ loanNumber: 'ln-002', customerName: 'asha' });
    expect(component.dataSource.filteredData).toEqual([]);

    expect(component.dataSource.sortingDataAccessor(loans[1], 'customerName')).toBe('existing customer');
    expect(component.dataSource.sortingDataAccessor(loans[0], 'status')).toBe(0);
    expect(component.dataSource.sortingDataAccessor(loans[1], 'status')).toBe(1);
    expect(component.dataSource.sortingDataAccessor(loans[0], 'loanAmount')).toBe(10000);
  });

  it('sets a recoverable error state when either API request fails', () => {
    routeParams.next(convertToParamMap({}));
    http.expectOne(req => req.url === `${rootUrl}/api/loans`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeTrue();
    expect(component.errorMessage).toBe('Failed to load loan records. Please verify your connection.');
  });

  it('handles a failure while loading customer records', () => {
    routeParams.next(convertToParamMap({}));
    http.expectOne(req => req.url === `${rootUrl}/api/loans`)
      .flush(new Blob([JSON.stringify(createLoans())]));
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeTrue();
    expect(component.errorMessage).toBe('Failed to load loan records. Please verify your connection.');
  });

  it('uses a fallback route when there is no browser history', () => {
    spyOnProperty(window.history, 'length', 'get').and.returnValue(1);
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.goBack();
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('clears the customer filter by navigating to the unfiltered loans list', () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.clearCustomerFilter();
    expect(navigate).toHaveBeenCalledWith(['/loans']);
  });

  it('opens the loan-create dialog and reloads after a successful create', async () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    await component.openCreateLoanDialog();

    expect(dialog.open).toHaveBeenCalled();
    expect(dialog.open.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({
      width: '600px',
      disableClose: true
    }));
    await flushLoad([], []);
  });

  it('does not reload after the loan-create dialog is cancelled', async () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(false));
    dialog.open.and.returnValue(dialogRef);

    await component.openCreateLoanDialog();

    http.expectNone(req => req.url === `${rootUrl}/api/loans`);
    http.expectNone(req => req.url === `${rootUrl}/api/customers`);
  });

  it('uses browser history when navigating back', () => {
    spyOnProperty(window.history, 'length', 'get').and.returnValue(2);
    component.goBack();
    expect(location.back).toHaveBeenCalled();
  });

  it('handles absent loan numbers and customer objects in its search predicate', () => {
    const predicate = component.dataSource.filterPredicate;
    const loan = { loanId: 90, loanNumber: undefined, customer: null } as unknown as Loan;

    expect(predicate(loan, JSON.stringify({ loanNumber: '', customerName: '' }))).toBeTrue();
    expect(predicate(loan, JSON.stringify({ loanNumber: 'LN-', customerName: '' }))).toBeFalse();
    expect(predicate(loan, JSON.stringify({ loanNumber: '', customerName: 'asha' }))).toBeFalse();
  });

  it('uses the generic loan field for unknown sorting columns', () => {
    const loan = { loanId: 99, loanNumber: 'LN-099', interestRate: 15 } as Loan;
    expect(component.dataSource.sortingDataAccessor(loan, 'interestRate')).toBe(15);
  });


  it('sorts both open and closed loans by status', () => {
    const accessor = component.dataSource.sortingDataAccessor;
    expect(accessor({ isClosed: false } as Loan, 'status')).toBe(0);
    expect(accessor({ isClosed: true } as Loan, 'status')).toBe(1);
  });

  it('leaves a loan customer null when the loan has no customer ID', async () => {
    routeParams.next(convertToParamMap({}));
    const loanRequest = http.expectOne(req => req.url === `${rootUrl}/api/loans`);
    const customerRequest = http.expectOne(`${rootUrl}/api/customers`);
    loanRequest.flush(new Blob([JSON.stringify([{ loanId: 202, isClosed: false }])]));
    customerRequest.flush(new Blob(['[]']));
    await waitForLoans(() => !component.isLoading);

    expect(component.dataSource.data[0].customer).toBeNull();
  });

});

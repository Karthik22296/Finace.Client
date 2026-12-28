import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { CollectionRouteComponent } from './collection-route.component';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { AuthService } from '../../../core/services/auth.service';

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
  let dialog: jasmine.SpyObj<MatDialog>;
  const rootUrl = 'https://api.example.test';

  function createFixture(user: { branchId?: number | null } = { branchId: 7 }) {
    auth.currentUser.and.returnValue(user);
    fixture = TestBed.createComponent(CollectionRouteComponent);
    component = fixture.componentInstance;
    (component as any).dialog = dialog;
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
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [CollectionRouteComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  it('loads only open loans in the current branch that have not already been collected', async () => {
    createFixture();
    await loadRouteData(
      [
        { loanId: 101, loanNumber: 'LN-101', customerId: 10, isClosed: false, balanceAmount: 250 },
        { loanId: 102, loanNumber: 'LN-102', customerId: 20, isClosed: false, balanceAmount: 150 },
        { loanId: 103, loanNumber: 'LN-103', customerId: 10, isClosed: false, balanceAmount: 100 },
        { loanId: 104, loanNumber: 'LN-104', customerId: 30, isClosed: false, balanceAmount: 80 },
        { loanId: 105, loanNumber: 'LN-105', customerId: 10, isClosed: true, balanceAmount: 20 }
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
    expect(component.activeLoans[0].customer?.fullName).toBe('Asha Customer');
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeFalse();
  });

  it('filters the route by loan number, loan ID, customer ID and customer name', async () => {
    createFixture();
    await loadRouteData(
      [{ loanId: 101, loanNumber: 'LN-101', customerId: 10, isClosed: false, customer: { fullName: 'Asha Customer' } }],
      [],
      [{ customerId: 10, fullName: 'Asha Customer' }]
    );

    component.searchTerm = '  asha  ';
    expect(component.filteredLoans.length).toBe(1);
    component.searchTerm = '101';
    expect(component.filteredLoans.length).toBe(1);
    component.searchTerm = '10';
    expect(component.filteredLoans.length).toBe(1);
    component.searchTerm = 'no-match';
    expect(component.filteredLoans).toEqual([]);
    component.searchTerm = ' ';
    expect(component.filteredLoans).toBe(component.activeLoans);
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
      { loanId: 1, customerId: 99, isClosed: false }
    ])]));
    collectionRequest.flush(new Blob(['[]']));
    customerRequest.flush(new Blob([JSON.stringify([{ customerId: 99, fullName: 'Unassigned Branch Customer' }])]));

    await waitFor(() => !component.isLoading);
    expect(component.activeLoans.length).toBe(1);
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
  });

  it('does not filter anything when the search term is empty', () => {
    createFixture();
    component.activeLoans = [
      { loanId: 1, loanNumber: 'LN-1' } as never,
      { loanId: 2, loanNumber: 'LN-2' } as never
    ];
    component.searchTerm = '';
    expect(component.filteredLoans).toBe(component.activeLoans);
    component.searchTerm = '   ';
    expect(component.filteredLoans).toBe(component.activeLoans);
  });
  it('uses the loan ID, customer ID and customer name search fallbacks', () => {
    createFixture();
    const loan = {
      loanNumber: 'LN-OTHER',
      loanId: 77,
      customerId: 88,
      customer: { fullName: 'Unique Search Customer' }
    } as never;
    component.activeLoans = [loan];

    component.searchTerm = '77';
    expect(component.filteredLoans).toEqual([loan]);
    component.searchTerm = '88';
    expect(component.filteredLoans).toEqual([loan]);
    component.searchTerm = 'unique search';
    expect(component.filteredLoans).toEqual([loan]);
    component.searchTerm = 'no-match';
    expect(component.filteredLoans).toEqual([]);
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

  it('uses the dashboard route when going back without browser history', () => {
    createFixture();
    spyOnProperty(window.history, 'length', 'get').and.returnValue(1);
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    component.goBack();

    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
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
    expect(component.activeLoans[0].customer).toBeNull();
    expect(component.activeLoans[1].customer).toBeNull();
  });


  it('matches route search by loan number, loan ID, customer ID and customer name', () => {
    createFixture();
    const loan = {
      loanNumber: 'LN-SEARCH',
      loanId: 901,
      customerId: 902,
      customer: { fullName: 'Customer Search' }
    } as never;
    component.activeLoans = [loan];

    component.searchTerm = 'LN-SEARCH';
    expect(component.filteredLoans).toEqual([loan]);
    component.searchTerm = '901';
    expect(component.filteredLoans).toEqual([loan]);
    component.searchTerm = '902';
    expect(component.filteredLoans).toEqual([loan]);
    component.searchTerm = 'customer search';
    expect(component.filteredLoans).toEqual([loan]);
    component.searchTerm = 'missing';
    expect(component.filteredLoans).toEqual([]);
  });


  it('returns no search matches when all optional searchable loan fields are missing', () => {
    createFixture();
    const loan = { loanNumber: undefined, loanId: undefined, customerId: undefined, customer: null } as never;
    component.activeLoans = [loan];

    component.searchTerm = 'anything';
    expect(component.filteredLoans).toEqual([]);
    component.searchTerm = ' ';
    expect(component.filteredLoans).toEqual([loan]);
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

});

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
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
  const rootUrl = 'https://api.example.test';

  function createFixture(user: { branchId?: number | null } = { branchId: 7 }) {
    auth.currentUser.and.returnValue(user);
    fixture = TestBed.createComponent(CollectionRouteComponent);
    component = fixture.componentInstance;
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
    TestBed.configureTestingModule({
      imports: [CollectionRouteComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth },
        { provide: MatDialog, useValue: jasmine.createSpyObj<MatDialog>('MatDialog', ['open']) }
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

    await new Promise(resolve => setTimeout(resolve, 10));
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
});

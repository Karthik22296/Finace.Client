import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Customer } from '../../../../api/models/customer';
import { CustomersListComponent, CustomerRowVM } from './customers-list.component';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for asynchronous component state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

async function waitForRequest(http: HttpTestingController, url: string) {
  let req = http.match(url)[0];
  await waitFor(() => {
    if (!req) {
      req = http.match(url)[0];
    }
    return Boolean(req);
  });
  return req;
}

describe('CustomersListComponent', () => {
  let fixture: ComponentFixture<CustomersListComponent>;
  let component: CustomersListComponent;
  let http: HttpTestingController;
  let router: Router;
  let dialog: jasmine.SpyObj<MatDialog>;
  const rootUrl = 'https://api.example.test';

  const customers = [
    {
      customerId: 1,
      fullName: 'Alice Kumar',
      mobileNumber: '9876543210',
      branchId: 1,
      occupationType: 'Salaried',
      isActive: true,
      idProofNumber: 'ID-1',
      createdAt: '2026-06-10T10:00:00Z',
      loans: [
        { isClosed: false, balanceAmount: 100, status: 'Green' },
        { isClosed: true, balanceAmount: 50 }
      ]
    },
    {
      customerId: 2,
      fullName: 'Bala Ravi',
      mobileNumber: '9123456780',
      branchId: 1,
      occupationType: 'Business',
      isActive: true,
      idProofNumber: '',
      createdAt: '2026-06-11T10:00:00Z',
      loans: []
    },
    {
      customerId: 3,
      fullName: 'Chitra Devi',
      mobileNumber: '9000011111',
      branchId: 2,
      occupationType: 'Individual',
      isActive: false,
      idProofNumber: 'ID-3',
      createdAt: '2026-06-12T10:00:00Z',
      loans: [{ isClosed: true, balanceAmount: 25 }]
    },
    {
      customerId: 4,
      fullName: 'Dinesh Kumar',
      mobileNumber: '9000022222',
      branchId: 2,
      occupationType: '',
      isActive: true,
      idProofNumber: 'ID-4',
      createdAt: '2026-06-13T10:00:00Z',
      loans: [{ isClosed: false, balanceAmount: 500, status: 'Red' }]
    },
    {
      customerId: 5,
      fullName: 'Esha Nair',
      mobileNumber: '9000033333',
      branchId: 2,
      occupationType: 'Self Employed',
      isActive: true,
      idProofNumber: 'ID-5',
      createdAt: '2026-06-14T10:00:00Z',
      loans: []
    }
  ] as unknown as Customer[];

  beforeEach(async () => {
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [CustomersListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialog, useValue: dialog }
      ]
    }).overrideComponent(CustomersListComponent, {
      set: { providers: [{ provide: MatDialog, useValue: dialog }] }
    });

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    fixture = TestBed.createComponent(CustomersListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    http.expectOne(`${rootUrl}/api/customers/paged?page=1&pageSize=100`).flush('not found', {
      status: 404,
      statusText: 'Not Found'
    });
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify(customers)]));
    const loansReq = await waitForRequest(http, `${rootUrl}/api/loans`);
    loansReq.flush(new Blob([JSON.stringify([])]));
    await waitFor(() => !component.isLoading());
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('loads customers without fetching branches and computes summary counts', () => {
    expect(component.totalCount()).toBe(5);
    expect(component.activeCount()).toBe(4);
    expect(component.withLoansCount()).toBe(2);
    expect(component.hasError()).toBeFalse();
  });

  it('precomputes CustomerRowVM fields including overdue loan status', () => {
    const rows = component.allRows();
    const alice = rows.find(row => row.customerId === 1)!;
    const bala = rows.find(row => row.customerId === 2)!;
    const chitra = rows.find(row => row.customerId === 3)!;
    const dinesh = rows.find(row => row.customerId === 4)!;
    const esha = rows.find(row => row.customerId === 5)!;

    expect(alice.idCode).toBe('CUST-001');
    expect(alice.formattedMobile).toBe('98765 43210');
    expect(alice.typeLabel).toBe('Salaried');
    expect(alice.loanStatusLabel).toBe('Active');
    expect(alice.loanStatusTone).toBe('active');
    expect(alice.outstanding).toBe(150);

    expect(bala.loanStatusLabel).toBe('Pending KYC');
    expect(bala.loanStatusTone).toBe('pending');
    expect(chitra.loanStatusLabel).toBe('Inactive');
    expect(chitra.loanStatusTone).toBe('inactive');
    expect(dinesh.typeLabel).toBe('Individual');
    expect(dinesh.loanStatusLabel).toBe('Overdue');
    expect(dinesh.loanStatusTone).toBe('overdue');
    expect(esha.loanStatusLabel).toBe('No Loan');
    expect(esha.loanStatusTone).toBe('neutral');
  });

  it('filters by ID, name, raw or formatted mobile, type, and status', () => {
    component.idFilter.set('cust-001');
    expect(component.filteredRows().map(row => row.customerId)).toEqual([1]);

    component.resetFilters();
    component.nameFilter.set('bala');
    expect(component.filteredRows().map(row => row.customerId)).toEqual([2]);

    component.resetFilters();
    component.mobileFilter.set('9876543210');
    expect(component.filteredRows().map(row => row.customerId)).toEqual([1]);

    component.resetFilters();
    component.selectedCustomerType.set('Business');
    expect(component.filteredRows().map(row => row.customerId)).toEqual([2]);

    component.resetFilters();
    component.selectedStatus.set('Overdue');
    expect(component.filteredRows().map(row => row.customerId)).toEqual([4]);

    component.resetFilters();
    expect(component.hasActiveFilters()).toBeFalse();
    expect(component.filteredRows()).toHaveSize(5);
  });

  it('toggles sort direction and sorts rows across columns', () => {
    component.toggleSort('outstanding');
    expect(component.sortKey()).toBe('outstanding');
    expect(component.sortDir()).toBe('asc');
    expect(component.filteredRows()[component.filteredRows().length - 1].customerId).toBe(4);

    component.toggleSort('outstanding');
    expect(component.sortDir()).toBe('desc');
    expect(component.filteredRows()[0].customerId).toBe(4);

    component.toggleSort('fullName');
    expect(component.sortKey()).toBe('fullName');
    expect(component.sortDir()).toBe('asc');
    expect(component.filteredRows()[0].customerId).toBe(1);
  });

  it('resets virtual scroll to index 0 when filters or sort change', () => {
    const viewport = component.viewport();
    if (viewport) {
      spyOn(viewport, 'scrollToIndex');
      component.toggleSort('fullName');
      expect(viewport.scrollToIndex).toHaveBeenCalledWith(0);

      component.onTextFilterInput('nameFilter', { target: { value: 'alice' } } as unknown as Event);
      expect(viewport.scrollToIndex).toHaveBeenCalledTimes(2);
    }
    expect(component.nameFilter()).toBe('alice');
  });

  it('tracks active menu row state and ignores missing IDs', () => {
    const row = component.allRows()[0];
    component.onMenuOpened(row);
    expect(component.activeMenuRowId()).toBe(1);
    component.onMenuClosed();
    expect(component.activeMenuRowId()).toBeNull();

    component.onMenuOpened({ customerId: 0 } as CustomerRowVM);
    expect(component.activeMenuRowId()).toBeNull();
  });

  it('navigates to customer creation and loan history', () => {
    const row = component.allRows()[0];
    component.openCreateCustomerDialog();
    component.viewLoanHistory(row);

    expect(router.navigate).toHaveBeenCalledWith(['/customers/new']);
    expect(router.navigate).toHaveBeenCalledWith(['/loans'], { queryParams: { customerId: 1 } });
  });

  it('opens a customer-specific loan dialog and navigates on success', async () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    await component.openCreateLoanForCustomer(component.allRows()[0]);

    expect(dialog.open).toHaveBeenCalledWith(jasmine.any(Function), jasmine.objectContaining({
      width: '860px',
      maxWidth: '96vw',
      disableClose: true,
      data: { customerId: 1 }
    }));
    expect(router.navigate).toHaveBeenCalledWith(['/loans']);
  });

  it('sets an error state when loading customers fails', () => {
    component.loadCustomers();
    http.expectOne(`${rootUrl}/api/customers/paged?page=1&pageSize=100`).flush({ message: 'Database unavailable' }, {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.isLoading()).toBeFalse();
    expect(component.hasError()).toBeTrue();
    expect(component.errorMessage()).toBe('Database unavailable');
  });

  it('loads paged customers lazily on scroll and deduplicates appended pages', () => {
    component.loadCustomers();
    http.expectOne(`${rootUrl}/api/customers/paged?page=1&pageSize=100`).flush({
      items: [
        { customerId: 1, fullName: 'Page One A', idProofNumber: 'ID-1', isActive: true, activeLoanCount: 1, outstandingBalance: 1000, loanStatus: 'Active' },
        { customerId: 2, fullName: 'Page One B', idProofNumber: 'ID-2', isActive: true, activeLoanCount: 0, outstandingBalance: 0, loanStatus: 'No Loan' }
      ],
      totalCount: 150,
      page: 1,
      pageSize: 100,
      hasMore: true
    });

    expect(component.usingPagedEndpoint()).toBeTrue();
    expect(component.allRows().length).toBe(2);
    expect(component.totalCount()).toBe(150);
    expect(component.hasMore()).toBeTrue();

    // Active filter prevents eager background loading
    component.nameFilter.set('Page');
    component.onViewportScroll(0);
    http.expectNone(`${rootUrl}/api/customers/paged?page=2&pageSize=100`);

    component.nameFilter.set('');
    component.onViewportScroll(0);
    expect(component.isLoadingMore()).toBeTrue();

    http.expectOne(`${rootUrl}/api/customers/paged?page=2&pageSize=100`).flush({
      items: [
        { customerId: 2, fullName: 'Duplicate Two', idProofNumber: 'ID-2', isActive: true, activeLoanCount: 0, outstandingBalance: 0, loanStatus: 'No Loan' },
        { customerId: 3, fullName: 'Page Two C', idProofNumber: 'ID-3', isActive: true, activeLoanCount: 1, outstandingBalance: 500, loanStatus: 'Overdue' }
      ],
      totalCount: 150,
      page: 2,
      pageSize: 100,
      hasMore: false
    });

    expect(component.isLoadingMore()).toBeFalse();
    expect(component.currentPage()).toBe(2);
    expect(component.hasMore()).toBeFalse();
    expect(component.allRows().map(row => row.customerId)).toEqual([1, 2, 3]);
    expect(component.totalCount()).toBe(150);
  });

  it('opens customer drawer on normal clicks, ignores modifier clicks, and tracks rows cleanly', () => {
    const openCustomer = spyOn(component.entityDrawer, 'openCustomer');
    const normal = { metaKey: false, ctrlKey: false, shiftKey: false, button: 0, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openCustomerDrawer(3, normal);
    expect(normal.preventDefault).toHaveBeenCalledTimes(1);
    expect(openCustomer).toHaveBeenCalledWith(3);

    const shiftClick = { metaKey: false, ctrlKey: false, shiftKey: true, button: 0, preventDefault: jasmine.createSpy('preventDefault') } as unknown as MouseEvent;
    component.openCustomerDrawer(4, shiftClick);
    expect(shiftClick.preventDefault).not.toHaveBeenCalled();
    expect(openCustomer).toHaveBeenCalledTimes(1);

    const row = component.allRows()[0];
    expect(component.trackByCustomerId(0, row)).toBe(row.customerId);
    expect(component.trackByCustomerId(2, { ...row, customerId: 0 })).toBe(2);
  });

  it('handles option filters, invalid created dates, and closed/neutral customer statuses', async () => {
    component.loadCustomers();
    http.expectOne(`${rootUrl}/api/customers/paged?page=1&pageSize=100`).flush('not found', {
      status: 404,
      statusText: 'Not Found'
    });
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify([
      { customerId: 10, fullName: 'No Loan KYC', idProofNumber: 'ID-1', isActive: true, createdAt: 'bad-date', loans: [] },
      { customerId: 11, fullName: 'Closed Loan', idProofNumber: 'ID-2', isActive: true, loans: [{ isClosed: true }] },
      { customerId: 12, fullName: 'Numeric Overdue', idProofNumber: 'ID-3', isActive: true, loans: [{ isClosed: false, status: 2 }] }
    ])]));
    const loansReq = await waitForRequest(http, `${rootUrl}/api/loans`);
    loansReq.flush(new Blob([JSON.stringify([])]));
    await new Promise(resolve => setTimeout(resolve, 20));

    const statuses = component.allRows().map(r => r.loanStatusLabel);
    expect(statuses).toContain('No Loan');
    expect(statuses).toContain('Closed');
    expect(statuses).toContain('Overdue');
    expect(component.allRows()[0].createdDate).toBe('—');

    component.onOptionFilterInput('selectedStatus', { target: { value: 'Any' } } as unknown as Event);
    expect(component.selectedStatus()).toBe('');
    component.onOptionFilterInput('selectedCustomerType', { target: { value: 'Business' } } as unknown as Event);
    expect(component.selectedCustomerType()).toBe('Business');

    component.onOptionFilterSelected('selectedStatus', { option: { value: 'Overdue' } } as MatAutocompleteSelectedEvent);
    expect(component.selectedStatus()).toBe('Overdue');
    component.onOptionFilterSelected('selectedStatus', { option: { value: 'Any' } } as MatAutocompleteSelectedEvent);
    expect(component.selectedStatus()).toBe('');
  });

  it('joins loans from /api/loans when /api/customers omits nested loans', async () => {
    component.loadCustomers();
    http.expectOne(`${rootUrl}/api/customers/paged?page=1&pageSize=100`).flush('not found', {
      status: 404,
      statusText: 'Not Found'
    });
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify([
      { customerId: 101, fullName: 'Joined User', idProofNumber: 'ID-101', isActive: true, createdAt: '2026-12-29T00:00:00Z' }
    ])]));
    const loansReq = await waitForRequest(http, `${rootUrl}/api/loans`);
    loansReq.flush(new Blob([JSON.stringify([
      { loanId: 1, customerId: 101, isClosed: false, balanceAmount: 4500, status: 'Green' },
      { loanId: 2, customerId: 101, isClosed: false, balanceAmount: 1500, status: 'Green' }
    ])]));
    await waitFor(() => component.allRows().length === 1 && component.allRows()[0].customerId === 101);

    expect(component.allRows()[0].loanStatusLabel).toBe('Active');
    expect(component.allRows()[0].outstanding).toBe(6000);
    expect(component.withLoansCount()).toBe(1);
  });

  it('uses pre-aggregated loan summary fields without calling /api/loans', async () => {
    component.loadCustomers();
    http.expectOne(`${rootUrl}/api/customers/paged?page=1&pageSize=100`).flush('not found', {
      status: 404,
      statusText: 'Not Found'
    });
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify([
      {
        customerId: 201,
        fullName: 'Active Summary',
        idProofNumber: 'ID-201',
        isActive: true,
        activeLoanCount: 2,
        outstandingBalance: 12500,
        loanStatus: 'Active'
      },
      {
        customerId: 202,
        fullName: 'Overdue Summary',
        idProofNumber: 'ID-202',
        isActive: true,
        activeLoanCount: 1,
        outstandingBalance: 8000,
        loanStatus: 'Overdue'
      },
      {
        customerId: 203,
        fullName: 'Closed Summary',
        idProofNumber: 'ID-203',
        isActive: true,
        activeLoanCount: 0,
        outstandingBalance: 0,
        loanStatus: 'Closed'
      },
      {
        customerId: 204,
        fullName: 'No Loan Summary',
        idProofNumber: 'ID-204',
        isActive: true,
        activeLoanCount: 0,
        outstandingBalance: 0,
        loanStatus: 'No Loan'
      }
    ])]));

    await waitFor(() => component.allRows().length === 4 && component.allRows()[0].customerId === 201);
    http.expectNone(`${rootUrl}/api/loans`);

    const byId = new Map(component.allRows().map(row => [row.customerId, row]));
    expect(byId.get(201)?.loanStatusLabel).toBe('Active');
    expect(byId.get(201)?.loanStatusTone).toBe('active');
    expect(byId.get(201)?.outstanding).toBe(12500);

    expect(byId.get(202)?.loanStatusLabel).toBe('Overdue');
    expect(byId.get(202)?.loanStatusTone).toBe('overdue');
    expect(byId.get(202)?.outstanding).toBe(8000);

    expect(byId.get(203)?.loanStatusLabel).toBe('Closed');
    expect(byId.get(203)?.loanStatusTone).toBe('closed');
    expect(byId.get(203)?.outstanding).toBe(0);

    expect(byId.get(204)?.loanStatusLabel).toBe('No Loan');
    expect(byId.get(204)?.loanStatusTone).toBe('neutral');
    expect(byId.get(204)?.outstanding).toBe(0);

    expect(component.withLoansCount()).toBe(2);
  });

  it('clears the branch filter by navigating to /customers with branchId=null', () => {
    (router.navigate as jasmine.Spy).calls.reset();
    component.clearBranchFilter();
    expect(router.navigate).toHaveBeenCalledWith(['/customers'], {
      queryParams: { branchId: null },
      queryParamsHandling: 'merge'
    });
  });
});

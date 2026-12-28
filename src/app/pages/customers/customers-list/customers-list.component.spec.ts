import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNativeDateAdapter } from '@angular/material/core';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Customer } from '../../../../api/models/customer';
import { CustomersListComponent } from './customers-list.component';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for asynchronous component state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('CustomersListComponent', () => {
  let fixture: ComponentFixture<CustomersListComponent>;
  let component: CustomersListComponent;
  let http: HttpTestingController;
  let router: Router;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let location: jasmine.SpyObj<Location>;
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
        { isClosed: false, balanceAmount: 100 },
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
      loans: []
    }
  ] as unknown as Customer[];

  beforeEach(async () => {
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    TestBed.configureTestingModule({
      imports: [CustomersListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Location, useValue: location },
        provideNativeDateAdapter(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    fixture = TestBed.createComponent(CustomersListComponent);
    component = fixture.componentInstance;
    (component as unknown as { snackBar: jasmine.SpyObj<MatSnackBar> }).snackBar = snackBar;
    (component as any).dialog = dialog;
    (component as any).location = location;
    fixture.detectChanges();

    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify(customers)]));
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob([JSON.stringify([
      { branchId: 1, branchName: 'Main Branch', isActive: true },
      { branchId: 2, branchName: 'Closed Branch', isActive: false },
      { branchName: 'No ID Branch', isActive: true }
    ])]));
    await waitFor(() => !component.isLoading && component.dataSource.data.length === customers.length && component.branches.length === 1);
  });

  afterEach(() => http.verify());

  it('loads customers and maps only active branches', () => {
    expect(component.dataSource.data.length).toBe(4);
    expect(component.branches).toEqual([{ id: 1, name: 'Main Branch' }]);
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeFalse();
  });

  it('calculates customer KPIs from active status, KYC and loan state', () => {
    component.dataSource.data = customers;
    expect(component.activeCustomersCount).toBe(3);
    expect(component.pendingKycCount).toBe(1);
    expect(component.noActiveLoanCount).toBe(2);
  });

  it('formats customer type, loan status and outstanding balance', () => {
    expect(component.getCustomerType(customers[0])).toBe('Salaried');
    expect(component.getCustomerType(customers[3])).toBe('Individual');
    expect(component.getCustomerLoanStatus(customers[0])).toBe('Active');
    expect(component.getCustomerLoanStatus(customers[1])).toBe('Pending KYC');
    expect(component.getCustomerLoanStatus(customers[2])).toBe('Inactive');
    expect(component.getCustomerLoanStatus(customers[3])).toBe('No Loan');
    expect(component.getCustomerOutstanding(customers[0])).toBe(150);
    expect(component.getCustomerOutstanding(customers[1])).toBe(0);
  });

  it('filters by customer code, branch, type, status and creation date', () => {
    component.searchQuery = 'cust-001';
    component.selectedBranch = '1';
    component.selectedCustomerType = 'Salaried';
    component.selectedStatus = 'Active';
    component.selectedDate = new Date(customers[0].createdAt!);
    component.applyFilters();

    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([1]);

    component.searchQuery = 'no-match';
    component.applyFilters();
    expect(component.dataSource.filteredData).toEqual([]);
  });

  it('counts and resets all active filters', () => {
    component.searchQuery = 'alice';
    component.selectedBranch = '1';
    component.selectedCustomerType = 'Salaried';
    component.selectedStatus = 'Active';
    component.selectedDate = new Date(2026, 5, 10);
    expect(component.activeFiltersCount).toBe(5);

    component.resetFilters();

    expect(component.searchQuery).toBe('');
    expect(component.selectedBranch).toBe('');
    expect(component.selectedCustomerType).toBe('');
    expect(component.selectedStatus).toBe('');
    expect(component.selectedDate).toBeNull();
    expect(component.dataSource.filter).toBe('');
    expect(component.activeFiltersCount).toBe(0);
  });

  it('resolves a selected branch name and falls back to the selected ID', () => {
    component.branches = [{ id: 1, name: 'Main Branch' }];
    component.selectedBranch = '1';
    expect(component.getSelectedBranchName()).toBe('Main Branch');
    component.selectedBranch = '99';
    expect(component.getSelectedBranchName()).toBe('99');
  });

  it('tracks action menu opening and closing for a row', () => {
    component.onMenuOpened(customers[0]);
    expect(component.activeMenuRowId).toBe(1);
    component.onMenuClosed();
    expect(component.activeMenuRowId).toBeNull();
  });

  it('navigates to customer creation and loan history', () => {
    component.openCreateCustomerDialog();
    component.viewLoanHistory(customers[0]);

    expect(router.navigate).toHaveBeenCalledWith(['/customers/new']);
    expect(router.navigate).toHaveBeenCalledWith(['/loans'], { queryParams: { customerId: 1 } });
  });

  it('shows explicit messages when SMS, status changes and delete are unavailable', () => {
    component.sendSms(customers[0]);
    component.toggleCustomerStatus(customers[0]);
    component.deleteCustomer(customers[0]);

    expect(snackBar.open).toHaveBeenCalledWith('SMS integration is not configured. No message was sent.', 'Close', { duration: 3000 });
    expect(snackBar.open).toHaveBeenCalledWith('Status changes are not available from this screen. No data was changed.', 'Close', { duration: 3000 });
    expect(snackBar.open).toHaveBeenCalledWith('Customer deletion is not available yet. No data was deleted.', 'Close', { duration: 3000 });
  });

  it('uses the customer search subject to retain the latest search input', () => {
    component.onSearchInput('Alice');
    expect(component.searchQuery).toBe('Alice');
  });
  it('covers unfiltered and alternate customer search paths', () => {
    component.dataSource.data = customers;
    component.applyFilters();
    expect(component.dataSource.filteredData.length).toBe(4);

    component.searchQuery = 'bala';
    component.applyFilters();
    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([2]);

    component.searchQuery = '9123456780';
    component.applyFilters();
    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([2]);

    component.searchQuery = 'cust-003';
    component.applyFilters();
    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([3]);
  });

  it('covers individual branch, type, status and date filter mismatches', () => {
    component.dataSource.data = customers;
    component.selectedBranch = '99';
    component.applyFilters();
    expect(component.dataSource.filteredData).toEqual([]);

    component.selectedBranch = '';
    component.selectedCustomerType = 'Business';
    component.applyFilters();
    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([2]);

    component.selectedCustomerType = '';
    component.selectedStatus = 'Inactive';
    component.applyFilters();
    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([3]);

    component.selectedStatus = '';
    component.selectedDate = new Date(2026, 5, 12);
    component.applyFilters();
    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([3]);

    component.selectedDate = new Date(2026, 5, 14);
    component.applyFilters();
    expect(component.dataSource.filteredData).toEqual([]);
  });

  it('returns closed status for customers with only closed loans', () => {
    const closed = {
      customerId: 5,
      isActive: true,
      idProofNumber: 'ID-5',
      loans: [{ isClosed: true, balanceAmount: 10 }]
    } as unknown as Customer;
    expect(component.getCustomerLoanStatus(closed)).toBe('Closed');
    expect(component.getCustomerOutstanding({ customerId: 6, loans: undefined } as unknown as Customer)).toBe(0);
  });

  it('covers all sorting columns and the fallback accessor', () => {
    const customer = customers[0];
    expect(component.dataSource.sortingDataAccessor(customer, 'customerId')).toBe(1);
    expect(component.dataSource.sortingDataAccessor(customer, 'fullName')).toBe('alice kumar');
    expect(component.dataSource.sortingDataAccessor(customer, 'mobileNumber')).toBe('9876543210');
    expect(component.dataSource.sortingDataAccessor(customer, 'customerType')).toBe('salaried');
    expect(component.dataSource.sortingDataAccessor(customer, 'status')).toBe('active');
    expect(component.dataSource.sortingDataAccessor(customer, 'outstanding')).toBe(150);
    expect(component.dataSource.sortingDataAccessor(customer, 'branchId')).toBe(1);
  });

  it('does not set an active menu row when the customer ID is missing or zero', () => {
    component.onMenuOpened({ fullName: 'No ID' } as Customer);
    expect(component.activeMenuRowId).toBeNull();
    component.onMenuOpened({ customerId: 0, fullName: 'Zero ID' } as Customer);
    expect(component.activeMenuRowId).toBeNull();
  });

  it('applies the debounced search input to the data source', fakeAsync(() => {
    component.dataSource.data = customers;
    component.onSearchInput('  ALICE  ');
    tick(249);
    expect(component.dataSource.filter).toBe('');
    tick(1);
    expect(JSON.parse(component.dataSource.filter)).toEqual(jasmine.objectContaining({ search: 'alice' }));
    expect(component.dataSource.filteredData.map(customer => customer.customerId)).toEqual([1]);
  }));

  it('reports branch and customer load failures', () => {
    (component as any).loadBranches();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(snackBar.open).toHaveBeenCalledWith('Unable to load branch filters.', 'Close', { duration: 3000 });

    component.loadCustomers();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeTrue();
    expect(component.errorMessage).toBe('Failed to load customers from server. Please verify your connection.');
  });

  it('opens a customer-specific loan dialog and navigates after successful creation', async () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    await component.openCreateLoanForCustomer(customers[0]);

    expect(dialog.open).toHaveBeenCalledWith(jasmine.any(Function), jasmine.objectContaining({
      width: '600px',
      disableClose: true,
      data: { customerId: 1 }
    }));
    expect(router.navigate).toHaveBeenCalledWith(['/loans']);
  });

  it('does not navigate when the customer-specific loan dialog is cancelled', async () => {
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(false));
    dialog.open.and.returnValue(dialogRef);
    (router.navigate as jasmine.Spy).calls.reset();

    await component.openCreateLoanForCustomer(customers[0]);

    expect(router.navigate).not.toHaveBeenCalled();
  });


  it('handles missing customer name and phone values in the search predicate', () => {
    const predicate = component.dataSource.filterPredicate;
    const row = { customerId: 99, isActive: true, idProofNumber: 'ID-99', loans: [] } as unknown as Customer;

    expect(predicate(row, JSON.stringify({
      search: 'no-match', branch: '', type: '', status: '', date: null
    }))).toBeFalse();
    expect(predicate(row, JSON.stringify({
      search: 'cust-099', branch: '', type: '', status: '', date: null
    }))).toBeTrue();
  });

  it('rejects a date filter when a customer has no creation date', () => {
    const predicate = component.dataSource.filterPredicate;
    const row = { customerId: 100, isActive: true, idProofNumber: 'ID-100' } as unknown as Customer;

    expect(predicate(row, JSON.stringify({
      search: '', branch: '', type: '', status: '', date: new Date(2026, 0, 1).toDateString()
    }))).toBeFalse();
  });

  it('uses the sorting accessor fallback for properties without a special case', () => {
    const row = { customerId: 101, branchId: 7 } as Customer;
    expect(component.dataSource.sortingDataAccessor(row, 'branchId')).toBe(7);
  });


  it('goes back in browser history when a previous page exists', () => {
    spyOnProperty(window.history, 'length', 'get').and.returnValue(2);
    component.goBack();
    expect(location.back).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('tracks a row with a positive customer ID when its menu opens', () => {
    component.onMenuOpened({ customerId: 7, fullName: 'Customer' } as Customer);
    expect(component.activeMenuRowId).toBe(7);
  });

  it('uses zero defaults for missing customer sort values', () => {
    const row = {} as Customer;
    expect(component.dataSource.sortingDataAccessor(row, 'customerId')).toBe(0);
    expect(component.dataSource.sortingDataAccessor(row, 'fullName')).toBe('');
    expect(component.dataSource.sortingDataAccessor(row, 'mobileNumber')).toBe('');
  });

  it('counts no-active-loan customers with missing loan collections safely', () => {
    component.dataSource.data = [
      { customerId: 1, isActive: true, loans: undefined } as unknown as Customer,
      { customerId: 2, isActive: false, loans: [] } as unknown as Customer,
      { customerId: 3, isActive: true, loans: [{ isClosed: false }] } as unknown as Customer
    ];
    expect(component.noActiveLoanCount).toBe(1);
  });


  it('treats a loan with a missing balance as zero outstanding', () => {
    const customer = {
      customerId: 201,
      loans: [{ balanceAmount: undefined }, { balanceAmount: 25 }]
    } as unknown as Customer;

    expect(component.getCustomerOutstanding(customer)).toBe(25);
  });

});

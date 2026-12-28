import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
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
    const dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [CustomersListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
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
});

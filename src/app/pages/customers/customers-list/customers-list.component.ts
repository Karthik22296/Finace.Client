import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { goBack as navigateBack } from '../../../shared/utils/navigation.util';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { SelectionModel } from '@angular/cdk/collections';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule } from '@angular/material/sort';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatMenuModule } from '@angular/material/menu';
import { MatCardModule } from '@angular/material/card';
import { MatSelectModule } from '@angular/material/select';
import { MatDividerModule } from '@angular/material/divider';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { branchGetAll } from '../../../../api/fn/branch/branch-get-all';
import { Branch } from '../../../../api/models/branch';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Customer } from '../../../../api/models/customer';
import { BaseTableComponent } from '../../../shared/components/base-table.component';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { PhoneFormatPipe, CustomerCodePipe } from '../../../shared/pipes';

@Component({
  selector: 'app-customers-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDialogModule,
    MatCheckboxModule,
    MatMenuModule,
    MatCardModule,
    MatSelectModule,
    MatDividerModule,
    MatSnackBarModule,
    MatDatepickerModule,
    PhoneFormatPipe,
    CustomerCodePipe
  ],
  templateUrl: './customers-list.component.html',
  styleUrls: ['./customers-list.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CustomersListComponent extends BaseTableComponent<Customer> implements OnInit {
  private http = inject(HttpClient);
  private config = inject(ApiConfiguration);
  private location = inject(Location);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  // Selection Model for table checkboxes
  selection = new SelectionModel<Customer>(true, []);

  // Columns defined matching design spec
  displayedColumns: string[] = [
    'select',
    'actions',
    'index',
    'customerId',
    'fullName',
    'mobileNumber',
    'customerType',
    'status',
    'outstanding'
  ];

  // Filters
  searchQuery = '';
  selectedBranch = '';
  branches: Array<{ id: number; name: string }> = [];
  selectedCustomerType = '';
  selectedStatus = '';
  selectedDate: Date | null = null;
  private searchSubject = new Subject<string>();

  goBack(): void {
    navigateBack(this.location, this.router, '/dashboard');
  }

  ngOnInit(): void {
    this.dataSource.filterPredicate = (data: Customer, filterStr: string): boolean => {
      const f = JSON.parse(filterStr);
      const code = this.getCustomerCode(data.customerId).toLowerCase();
      const name = (data.fullName || '').toLowerCase();
      const mobile = (data.mobileNumber || '').toLowerCase();
      const type = this.getCustomerType(data).toLowerCase();
      const status = this.getCustomerLoanStatus(data).toLowerCase();

      const matchesSearch = !f.search || code.includes(f.search) || name.includes(f.search) || mobile.includes(f.search);
      const matchesBranch = !f.branch || String(data.branchId) === f.branch;
      const matchesType = !f.type || type === f.type.toLowerCase();
      const matchesStatus = !f.status || status === f.status.toLowerCase();
      const matchesDate = !f.date || (data.createdAt ? new Date(data.createdAt).toDateString() === new Date(f.date).toDateString() : false);

      return Boolean(matchesSearch && matchesBranch && matchesType && matchesStatus && matchesDate);
    };

    // Debounced search handling to avoid recalculating filter predicates on each keystroke
    this.searchSubject.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      this.applyFilters();
    });

    this.loadCustomers();
    this.loadBranches();
  }

  private loadBranches(): void {
    branchGetAll(this.http, this.config.rootUrl).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: async response => {
        const branches = await parseBlobJson<Branch[]>(response.body, []);
        this.branches = branches.filter(branch => branch.isActive !== false && branch.branchId !== undefined)
          .map(branch => ({ id: branch.branchId!, name: branch.branchName }));
        this.cdr.markForCheck();
      },
      error: () => this.snackBar.open('Unable to load branch filters.', 'Close', { duration: 3000 })
    });
  }

  getSelectedBranchName(): string {
    return this.branches.find(branch => String(branch.id) === this.selectedBranch)?.name || this.selectedBranch;
  }

  onSearchInput(value: string): void {
    this.searchQuery = value;
    this.searchSubject.next(value);
  }

  loadCustomers() {
    this.startLoading();
    customerGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async (response) => {
          this.dataSource.data = await parseBlobJson<Customer[]>(response.body, []);
          this.isLoading = false;
          this.clearError();
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.setError(err, 'Failed to load customers from server. Please verify your connection.');
          this.cdr.markForCheck();
        }
      });
  }

  // ── KPI Summary Calculations ───────────────────────────
  get activeCustomersCount(): number {
    return this.dataSource.data.filter(c => c.isActive).length;
  }

  get pendingKycCount(): number {
    return this.dataSource.data.filter(c => !c.idProofNumber).length;
  }

  get overdueCustomersCount(): number {
    return this.dataSource.data.filter(c => this.getCustomerLoanStatus(c) === 'Overdue').length;
  }

  // ── Helper Data Formatters ──────────────────────────────
  getCustomerCode(id?: number): string {
    if (!id) return 'CUST-000';
    return `CUST-${String(id).padStart(3, '0')}`;
  }

  getCustomerType(cust: Customer): string {
    return cust.occupationType || 'Individual';
  }

  formatMobile(num?: string): string {
    if (!num) return 'N/A';
    const clean = num.replace(/\D/g, '');
    if (clean.length === 10) {
      return `${clean.substring(0, 5)} ${clean.substring(5)}`;
    }
    return num;
  }

  getCustomerLoanStatus(cust: Customer): string {
    if (!cust.isActive) return 'Closed';
    if (!cust.idProofNumber) return 'Pending KYC';
    const loans = cust.loans || [];
    if (loans.some(loan => loan.status === 2)) return 'Overdue';
    if (loans.some(loan => loan.isClosed === false || loan.status === 0)) return 'Active';
    return loans.length ? 'Closed' : 'No Loan';
  }

  getCustomerOutstanding(cust: Customer): number {
    return (cust.loans || []).reduce((total, loan) => total + (loan.balanceAmount || 0), 0);
  }

  // ── Selection Logic ────────────────────────────────────
  isAllSelected() {
    const numSelected = this.selection.selected.length;
    const numRows = this.dataSource.data.length;
    return numSelected === numRows;
  }

  toggleAllRows() {
    if (this.isAllSelected()) {
      this.selection.clear();
      return;
    }
    this.selection.select(...this.dataSource.data);
  }

  checkboxLabel(row?: Customer): string {
    if (!row) {
      return `${this.isAllSelected() ? 'deselect' : 'select'} all`;
    }
    return `${this.selection.isSelected(row) ? 'deselect' : 'select'} row ${row.customerId}`;
  }

  // ── Filter Handlers ────────────────────────────────────
  applyFilters() {
    const filterObj = {
      search: (this.searchQuery || '').toLowerCase().trim(),
      branch: this.selectedBranch,
      type: this.selectedCustomerType,
      status: this.selectedStatus,
      date: this.selectedDate ? this.selectedDate.toISOString() : null
    };
    this.dataSource.filter = JSON.stringify(filterObj);
    this.cdr.markForCheck();
  }

  resetFilters() {
    this.searchQuery = '';
    this.selectedBranch = '';
    this.selectedCustomerType = '';
    this.selectedStatus = '';
    this.selectedDate = null;
    this.dataSource.filter = '';
    this.cdr.markForCheck();
  }

  get activeFiltersCount(): number {
    let count = 0;
    if (this.searchQuery.trim()) count++;
    if (this.selectedBranch) count++;
    if (this.selectedCustomerType) count++;
    if (this.selectedStatus) count++;
    if (this.selectedDate) count++;
    return count;
  }

  // Pagination & Active Row state
  pageSize = 10;
  pageIndex = 0;
  activeMenuRowId: number | null = null;
  Math = Math;

  get totalPages(): number {
    return Math.ceil(this.dataSource.filteredData.length / this.pageSize) || 1;
  }

  get pagedData(): Customer[] {
    const start = this.pageIndex * this.pageSize;
    return this.dataSource.filteredData.slice(start, start + this.pageSize);
  }

  getDisplayedPages(): (number | string)[] {
    const total = this.totalPages;
    if (total <= 5) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const current = this.pageIndex + 1;
    if (current <= 3) return [1, 2, 3, 4, 5, '...', total];
    if (current >= total - 2) return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    return [1, '...', current - 1, current, current + 1, '...', total];
  }

  goToPage(page: number | string) {
    if (typeof page === 'number') {
      this.pageIndex = page - 1;
      this.cdr.markForCheck();
    }
  }

  prevPage() {
    if (this.pageIndex > 0) {
      this.pageIndex--;
      this.cdr.markForCheck();
    }
  }

  nextPage() {
    if (this.pageIndex < this.totalPages - 1) {
      this.pageIndex++;
      this.cdr.markForCheck();
    }
  }

  onPageSizeChange(size: number) {
    this.pageSize = size;
    this.pageIndex = 0;
    this.cdr.markForCheck();
  }

  onMenuOpened(row: Customer) {
    if (row.customerId) this.activeMenuRowId = row.customerId;
  }

  onMenuClosed() {
    this.activeMenuRowId = null;
  }

  // ── Action Handlers ────────────────────────────────────
  openCreateCustomerDialog() {
    this.router.navigate(['/customers/new']);
  }

  async openCreateLoanForCustomer(customer: Customer) {
    const { LoanCreateComponent } = await import('../../loans/loan-create/loan-create.component');
    const dialogRef = this.dialog.open(LoanCreateComponent, {
      width: '600px',
      disableClose: true,
      data: { customerId: customer.customerId }
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result === true) {
        this.router.navigate(['/loans']);
      }
    });
  }

  openImportDialog() {
    this.snackBar.open('Import Customer feature opening...', 'Close', { duration: 2500 });
  }

  editCustomer(customer: Customer) {
    if (customer.customerId) this.router.navigate(['/customers', customer.customerId]);
  }

  viewLoanHistory(customer: Customer) {
    this.router.navigate(['/loans'], { queryParams: { customerId: customer.customerId } });
  }

  sendSms(_customer: Customer) {
    this.snackBar.open('SMS integration is not configured. No message was sent.', 'Close', { duration: 3000 });
  }

  toggleCustomerStatus(_customer: Customer) {
    this.snackBar.open('Status changes are not available from this screen. No data was changed.', 'Close', { duration: 3000 });
  }

  deleteCustomer(_customer: Customer) {
    this.snackBar.open('Customer deletion is not available yet. No data was deleted.', 'Close', { duration: 3000 });
  }
}



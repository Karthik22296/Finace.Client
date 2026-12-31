import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Router, RouterModule } from '@angular/router';
import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, catchError, from, map, of, switchMap } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { TableColumnDef, TableLayoutService } from '../../../core/services/table-layout.service';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { Customer } from '../../../../api/models/customer';
import { Loan } from '../../../../api/models/loan';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';
import { SkeletonTableComponent } from '../../../shared/components/skeleton';
import { VtableColSettingsMenuComponent } from '../../../shared/components/vtable-col-settings-menu.component';
import { CustomerCodePipe, PhoneFormatPipe } from '../../../shared/pipes';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { TableLayoutController } from '../../../shared/utils/table-layout-controller';
import { VtableColHeaderDirective } from '../../../shared/directives/vtable-col-header.directive';

export type CustomerSortKey =
  | 'idCode'
  | 'fullName'
  | 'formattedMobile'
  | 'typeLabel'
  | 'loanStatusLabel'
  | 'outstanding'
  | 'createdAt';

export type SortDirection = 'asc' | 'desc';

export type CustomerStatusTone = 'active' | 'pending' | 'overdue' | 'closed' | 'inactive' | 'neutral';

interface CustomerWithLoanSummary extends Customer {
  activeLoanCount?: number;
  outstandingBalance?: number;
  loanStatus?: string;
}

interface PagedCustomersResponse {
  items: CustomerWithLoanSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const CUSTOMERS_PAGE_SIZE = 100;
const LOAD_MORE_THRESHOLD = 25;

export interface CustomerRowVM {
  customerId: number;
  idCode: string;
  fullName: string;
  mobileRaw: string;
  formattedMobile: string;
  typeLabel: string;
  loanStatusLabel: string;
  loanStatusTone: CustomerStatusTone;
  outstanding: number;
  outstandingFormatted: string;
  createdDate: string;
  createdTimestamp: number;
  isActive: boolean;
  hasActiveLoan: boolean;
}

const INR_WHOLE = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

const DATE_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});

const DEFAULT_TYPE_OPTIONS = ['Individual', 'Self Employed', 'Business'] as const;

const CUSTOMER_TABLE_COLUMNS: readonly TableColumnDef[] = [
  { key: 'actions', defaultWidth: 52, hideable: false },
  { key: 'index', defaultWidth: 48, fixed: true },
  { key: 'idCode', label: 'Customer ID', defaultWidth: 115, minWidth: 85 },
  { key: 'fullName', label: 'Customer Name', defaultWidth: 220, minWidth: 130 },
  { key: 'formattedMobile', label: 'Mobile Number', defaultWidth: 150, minWidth: 110 },
  { key: 'typeLabel', label: 'Type', defaultWidth: 110, minWidth: 80 },
  { key: 'loanStatusLabel', label: 'Loan Status', defaultWidth: 135, minWidth: 95 },
  { key: 'outstanding', label: 'Outstanding', defaultWidth: 130, minWidth: 95 },
  { key: 'createdAt', label: 'Created', defaultWidth: 125, minWidth: 95 }
];

function isOverdueLoan(loan: Loan): boolean {
  const status: unknown = loan.status;
  if (typeof status === 'string') {
    return status.toLowerCase() === 'red';
  }
  return status === 2;
}

function hasPreAggregatedLoanSummary(customers: CustomerWithLoanSummary[]): boolean {
  return customers.every(customer => 'outstandingBalance' in customer && customer.outstandingBalance !== undefined);
}

function mergeLoansIntoCustomers(customers: CustomerWithLoanSummary[], loans: Loan[]): CustomerWithLoanSummary[] {
  const loansByCustomerId = new Map<number, Loan[]>();
  for (const loan of loans) {
    const cid = loan.customerId;
    if (cid === undefined || cid === null) continue;
    const list = loansByCustomerId.get(cid);
    if (list) {
      list.push(loan);
    } else {
      loansByCustomerId.set(cid, [loan]);
    }
  }

  return customers.map(customer => {
    if (customer.loans && customer.loans.length > 0) {
      return customer;
    }
    const cid = customer.customerId;
    const customerLoans = cid !== undefined && cid !== null ? (loansByCustomerId.get(cid) ?? []) : [];
    return { ...customer, loans: customerLoans };
  });
}

function resolveCustomerLoanStatus(customer: CustomerWithLoanSummary): { label: string; tone: CustomerStatusTone; hasActiveLoan: boolean } {
  const loans = customer.loans ?? [];
  const activeLoans = loans.filter(loan => loan.isClosed === false);
  const hasActiveLoan = customer.activeLoanCount !== undefined
    ? customer.activeLoanCount > 0
    : activeLoans.length > 0;

  if (!customer.isActive) {
    return { label: 'Inactive', tone: 'inactive', hasActiveLoan };
  }
  if (!customer.idProofNumber) {
    return { label: 'Pending KYC', tone: 'pending', hasActiveLoan };
  }

  const hasPreAggregated =
    customer.activeLoanCount !== undefined ||
    customer.loanStatus !== undefined ||
    customer.outstandingBalance !== undefined;

  if (hasPreAggregated) {
    const normalizedStatus = (customer.loanStatus ?? '').trim().toLowerCase();
    if (normalizedStatus === 'overdue' || normalizedStatus === 'red') {
      return { label: 'Overdue', tone: 'overdue', hasActiveLoan: true };
    }
    if (normalizedStatus === 'active' || normalizedStatus === 'green' || hasActiveLoan) {
      return { label: 'Active', tone: 'active', hasActiveLoan: true };
    }
    if (normalizedStatus === 'closed') {
      return { label: 'Closed', tone: 'closed', hasActiveLoan: false };
    }
    if (normalizedStatus === 'no loan' || normalizedStatus === 'noloan' || normalizedStatus === 'none' || normalizedStatus === '') {
      return { label: 'No Loan', tone: 'neutral', hasActiveLoan: false };
    }
  }

  if (activeLoans.some(isOverdueLoan)) {
    return { label: 'Overdue', tone: 'overdue', hasActiveLoan: true };
  }
  if (hasActiveLoan) {
    return { label: 'Active', tone: 'active', hasActiveLoan: true };
  }
  if (loans.length > 0) {
    return { label: 'Closed', tone: 'closed', hasActiveLoan: false };
  }
  return { label: 'No Loan', tone: 'neutral', hasActiveLoan: false };
}

function formatCreatedDate(value?: string): { label: string; timestamp: number } {
  if (!value) {
    return { label: '—', timestamp: 0 };
  }
  const date = new Date(value);
  const timestamp = date.getTime();
  if (Number.isNaN(timestamp)) {
    return { label: '—', timestamp: 0 };
  }
  return { label: DATE_FORMAT.format(date), timestamp };
}

@Component({
  selector: 'app-customers-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    ScrollingModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatMenuModule,
    PageBreadcrumbComponent,
    SkeletonTableComponent,
    VtableColSettingsMenuComponent,
    VtableColHeaderDirective
  ],
  templateUrl: './customers-list.component.html',
  styleUrl: './customers-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CustomersListComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  readonly entityDrawer = inject(EntityDrawerService);
  readonly colLayout = new TableLayoutController('customers-list', CUSTOMER_TABLE_COLUMNS, inject(TableLayoutService));

  constructor() {
    this.destroyRef.onDestroy(() => this.colLayout.destroy());
  }

  openCustomerDrawer(customerId: number, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    event?.preventDefault();
    this.entityDrawer.openCustomer(customerId);
  }

  private readonly customerCodePipe = new CustomerCodePipe();
  private readonly phoneFormatPipe = new PhoneFormatPipe();

  readonly viewport = viewChild(CdkVirtualScrollViewport);

  readonly isLoading = signal(true);
  readonly isLoadingMore = signal(false);
  readonly hasError = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly allRows = signal<CustomerRowVM[]>([]);
  readonly totalServerCount = signal<number | null>(null);
  readonly currentPage = signal(0);
  readonly hasMore = signal(false);
  readonly usingPagedEndpoint = signal(false);

  private activeLoadSub: Subscription | null = null;
  private viewportScrollSub: Subscription | null = null;

  readonly idFilter = signal('');
  readonly nameFilter = signal('');
  readonly mobileFilter = signal('');
  readonly selectedCustomerType = signal('');
  readonly selectedStatus = signal('');

  readonly sortKey = signal<CustomerSortKey>('idCode');
  readonly sortDir = signal<SortDirection>('asc');
  readonly activeMenuRowId = signal<number | null>(null);

  readonly totalCount = computed(() => {
    const serverTotal = this.totalServerCount();
    return this.usingPagedEndpoint() && serverTotal !== null ? serverTotal : this.allRows().length;
  });
  readonly activeCount = computed(() => this.allRows().filter(row => row.isActive).length);
  readonly withLoansCount = computed(() => this.allRows().filter(row => row.hasActiveLoan).length);

  readonly statusOptions: readonly string[] = [
    'Any',
    'Active',
    'Overdue',
    'Pending KYC',
    'Closed',
    'Inactive',
    'No Loan'
  ];

  readonly typeOptions = computed(() => {
    const options = new Set<string>(DEFAULT_TYPE_OPTIONS);
    for (const row of this.allRows()) {
      if (row.typeLabel) {
        options.add(row.typeLabel);
      }
    }
    return Array.from(options).sort((a, b) => a.localeCompare(b));
  });

  readonly hasActiveFilters = computed(() =>
    Boolean(
      this.idFilter().trim() ||
      this.nameFilter().trim() ||
      this.mobileFilter().trim() ||
      this.selectedCustomerType().trim() ||
      this.selectedStatus().trim()
    )
  );

  readonly filteredRows = computed(() => {
    const idQuery = this.idFilter().trim().toLowerCase();
    const nameQuery = this.nameFilter().trim().toLowerCase();
    const mobileQuery = this.mobileFilter().trim().toLowerCase();
    const mobileDigits = mobileQuery.replace(/\D/g, '');
    const typeRaw = this.selectedCustomerType().trim().toLowerCase();
    const typeQuery = typeRaw === 'any' ? '' : typeRaw;
    const statusRaw = this.selectedStatus().trim().toLowerCase();
    const statusQuery = statusRaw === 'any' ? '' : statusRaw;

    const filtered = this.allRows().filter(row => {
      const matchesId = !idQuery || row.idCode.toLowerCase().includes(idQuery) || String(row.customerId).includes(idQuery);
      const matchesName = !nameQuery || row.fullName.toLowerCase().includes(nameQuery);
      const matchesMobile = !mobileQuery ||
        row.formattedMobile.toLowerCase().includes(mobileQuery) ||
        row.mobileRaw.toLowerCase().includes(mobileQuery) ||
        (Boolean(mobileDigits) && row.mobileRaw.replace(/\D/g, '').includes(mobileDigits));
      const matchesType = !typeQuery || row.typeLabel.toLowerCase().includes(typeQuery);
      const matchesStatus = !statusQuery || row.loanStatusLabel.toLowerCase().includes(statusQuery);
      return matchesId && matchesName && matchesMobile && matchesType && matchesStatus;
    });

    const key = this.sortKey();
    const multiplier = this.sortDir() === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      switch (key) {
        case 'idCode':
          return (a.customerId - b.customerId) * multiplier;
        case 'fullName':
          return a.fullName.localeCompare(b.fullName) * multiplier;
        case 'formattedMobile':
          return a.mobileRaw.localeCompare(b.mobileRaw) * multiplier;
        case 'typeLabel':
          return a.typeLabel.localeCompare(b.typeLabel) * multiplier;
        case 'loanStatusLabel':
          return a.loanStatusLabel.localeCompare(b.loanStatusLabel) * multiplier;
        case 'outstanding':
          return (a.outstanding - b.outstanding) * multiplier;
        case 'createdAt':
          return (a.createdTimestamp - b.createdTimestamp) * multiplier;
      }
    });
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.activeLoadSub?.unsubscribe();
      this.viewportScrollSub?.unsubscribe();
    });
    this.loadCustomers();
  }

  onViewportScroll(index: number): void {
    if (!this.usingPagedEndpoint() || !this.hasMore() || this.isLoadingMore() || this.isLoading()) {
      return;
    }
    if (this.hasActiveFilters()) {
      return;
    }
    if (index + LOAD_MORE_THRESHOLD >= this.allRows().length) {
      this.loadNextPage();
    }
  }

  loadCustomers(): void {
    this.activeLoadSub?.unsubscribe();
    this.isLoading.set(true);
    this.isLoadingMore.set(false);
    this.hasError.set(false);
    this.errorMessage.set(null);
    this.currentPage.set(0);
    this.hasMore.set(false);
    this.totalServerCount.set(null);
    this.usingPagedEndpoint.set(false);

    const params = new HttpParams()
      .set('page', '1')
      .set('pageSize', String(CUSTOMERS_PAGE_SIZE));

    this.activeLoadSub = this.http
      .get<PagedCustomersResponse>(`${this.config.rootUrl}/api/customers/paged`, { params })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          const items = Array.isArray(response?.items) ? response.items : [];
          this.usingPagedEndpoint.set(true);
          this.totalServerCount.set(typeof response?.totalCount === 'number' ? response.totalCount : items.length);
          this.currentPage.set(typeof response?.page === 'number' ? response.page : 1);
          this.hasMore.set(Boolean(response?.hasMore));
          this.allRows.set(items.map(customer => this.toRowVM(customer)));
          this.isLoading.set(false);
          this.resetScroll();
          this.bindViewportScroll();
        },
        error: (err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 404) {
            this.loadAllCustomersFallback();
            return;
          }
          const serverMessage = (err as { error?: { message?: string } })?.error?.message;
          this.isLoading.set(false);
          this.hasError.set(true);
          this.errorMessage.set(
            typeof serverMessage === 'string' && serverMessage
              ? serverMessage
              : 'Failed to load customers from server. Please verify your connection.'
          );
        }
      });
  }

  loadNextPage(): void {
    if (!this.usingPagedEndpoint() || !this.hasMore() || this.isLoadingMore() || this.isLoading()) {
      return;
    }

    const nextPage = this.currentPage() + 1;
    this.isLoadingMore.set(true);
    const params = new HttpParams()
      .set('page', String(nextPage))
      .set('pageSize', String(CUSTOMERS_PAGE_SIZE));

    this.http
      .get<PagedCustomersResponse>(`${this.config.rootUrl}/api/customers/paged`, { params })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          const items = Array.isArray(response?.items) ? response.items : [];
          const existingIds = new Set(this.allRows().map(row => row.customerId));
          const appended = items
            .map(customer => this.toRowVM(customer))
            .filter(row => row.customerId === 0 || !existingIds.has(row.customerId));

          this.allRows.update(rows => [...rows, ...appended]);
          this.currentPage.set(typeof response?.page === 'number' ? response.page : nextPage);
          if (typeof response?.totalCount === 'number') {
            this.totalServerCount.set(response.totalCount);
          }
          this.hasMore.set(Boolean(response?.hasMore));
          this.isLoadingMore.set(false);
        },
        error: () => {
          this.isLoadingMore.set(false);
        }
      });
  }

  private bindViewportScroll(): void {
    const vp = this.viewport();
    if (!vp) return;
    this.viewportScrollSub?.unsubscribe();
    this.viewportScrollSub = vp.scrolledIndexChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(index => this.onViewportScroll(index));
  }

  private loadAllCustomersFallback(): void {
    this.activeLoadSub = customerGetAll(this.http, this.config.rootUrl)
      .pipe(
        switchMap(customersResponse => from(parseBlobJson<CustomerWithLoanSummary[]>(customersResponse.body, []))),
        switchMap(customers => {
          if (customers.length === 0 || hasPreAggregatedLoanSummary(customers)) {
            return of(customers);
          }

          return loanGetAll(this.http, this.config.rootUrl).pipe(
            catchError(() => of(null)),
            switchMap(loansResponse =>
              loansResponse
                ? from(parseBlobJson<Loan[]>(loansResponse.body, []))
                : of<Loan[]>([])
            ),
            map(loans => mergeLoansIntoCustomers(customers, loans))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: enrichedCustomers => {
          this.usingPagedEndpoint.set(false);
          this.totalServerCount.set(enrichedCustomers.length);
          this.hasMore.set(false);
          this.allRows.set(enrichedCustomers.map(customer => this.toRowVM(customer)));
          this.isLoading.set(false);
          this.resetScroll();
        },
        error: (err: unknown) => {
          const serverMessage = (err as { error?: { message?: string } })?.error?.message;
          this.isLoading.set(false);
          this.hasError.set(true);
          this.errorMessage.set(
            typeof serverMessage === 'string' && serverMessage
              ? serverMessage
              : 'Failed to load customers from server. Please verify your connection.'
          );
        }
      });
  }

  private toRowVM(customer: CustomerWithLoanSummary): CustomerRowVM {
    const status = resolveCustomerLoanStatus(customer);
    const outstanding = customer.outstandingBalance !== undefined
      ? customer.outstandingBalance
      : (customer.loans ?? []).reduce((total, loan) => total + (loan.balanceAmount ?? 0), 0);
    const created = formatCreatedDate(customer.createdAt);

    return {
      customerId: customer.customerId ?? 0,
      idCode: this.customerCodePipe.transform(customer.customerId),
      fullName: customer.fullName || 'N/A',
      mobileRaw: customer.mobileNumber ?? '',
      formattedMobile: this.phoneFormatPipe.transform(customer.mobileNumber),
      typeLabel: customer.occupationType || 'Individual',
      loanStatusLabel: status.label,
      loanStatusTone: status.tone,
      outstanding,
      outstandingFormatted: INR_WHOLE.format(outstanding),
      createdDate: created.label,
      createdTimestamp: created.timestamp,
      isActive: Boolean(customer.isActive),
      hasActiveLoan: status.hasActiveLoan
    };
  }

  onTextFilterInput(column: 'idFilter' | 'nameFilter' | 'mobileFilter', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this[column].set(value);
    this.resetScroll();
  }

  onOptionFilterInput(column: 'selectedCustomerType' | 'selectedStatus', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this[column].set(value.trim() === 'Any' ? '' : value);
    this.resetScroll();
  }

  onOptionFilterSelected(column: 'selectedCustomerType' | 'selectedStatus', event: MatAutocompleteSelectedEvent): void {
    const value = String(event.option.value ?? '');
    this[column].set(value.trim() === 'Any' ? '' : value);
    this.resetScroll();
  }

  toggleSort(key: CustomerSortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
    this.resetScroll();
  }

  resetFilters(): void {
    this.idFilter.set('');
    this.nameFilter.set('');
    this.mobileFilter.set('');
    this.selectedCustomerType.set('');
    this.selectedStatus.set('');
    this.resetScroll();
  }

  trackByCustomerId(index: number, row: CustomerRowVM): number {
    return row.customerId || index;
  }

  onMenuOpened(row: CustomerRowVM): void {
    this.activeMenuRowId.set(row.customerId > 0 ? row.customerId : null);
  }

  onMenuClosed(): void {
    this.activeMenuRowId.set(null);
  }

  openCreateCustomerDialog(): void {
    void this.router.navigate(['/customers/new']);
  }

  async openCreateLoanForCustomer(row: CustomerRowVM): Promise<void> {
    const { LoanCreateComponent } = await import('../../loans/loan-create/loan-create.component');
    const dialogRef = this.dialog.open(LoanCreateComponent, {
      width: '860px',
      maxWidth: '96vw',
      disableClose: true,
      data: { customerId: row.customerId }
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (result === true) {
          void this.router.navigate(['/loans']);
        }
      });
  }

  viewLoanHistory(row: CustomerRowVM): void {
    void this.router.navigate(['/loans'], { queryParams: { customerId: row.customerId } });
  }

  private resetScroll(): void {
    this.viewport()?.scrollToIndex(0);
  }
}

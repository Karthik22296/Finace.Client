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
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { TableColumnDef, TableLayoutService } from '../../../core/services/table-layout.service';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { Loan } from '../../../../api/models/loan';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';
import { SkeletonTableComponent } from '../../../shared/components/skeleton';
import { VtableColSettingsMenuComponent } from '../../../shared/components/vtable-col-settings-menu.component';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { TableLayoutController } from '../../../shared/utils/table-layout-controller';
import { VtableColHeaderDirective } from '../../../shared/directives/vtable-col-header.directive';

type LoanApiRecord = Loan & {
  customerName?: string | null;
  daysElapsed?: number | null;
  tenureDays?: number | null;
  status?: string | number | null;
};

interface PagedLoansResponse {
  items: LoanApiRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const LOANS_PAGE_SIZE = 100;
const LOANS_LOAD_MORE_THRESHOLD = 25;

export type LoanSortKey =
  | 'loanNumber'
  | 'customerName'
  | 'principal'
  | 'collected'
  | 'balance'
  | 'dailyDue'
  | 'startDate'
  | 'endDate'
  | 'statusLabel';

export type SortDirection = 'asc' | 'desc';

export type LoanStatusTone = 'green' | 'yellow' | 'red' | 'closed' | 'neutral';

export interface LoanRowVM {
  loanId: number;
  loanNumber: string;
  customerId: number | null;
  customerName: string;
  principal: number;
  principalFormatted: string;
  collected: number;
  collectedFormatted: string;
  balance: number;
  balanceFormatted: string;
  dailyDue: number;
  dailyDueFormatted: string;
  startDate: string;
  startTimestamp: number;
  endDate: string;
  endTimestamp: number;
  statusLabel: string;
  statusTone: LoanStatusTone;
  dayProgress: string;
  isClosed: boolean;
}

const INR_FORMAT = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
});

const DATE_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});

const LOAN_TABLE_COLUMNS: readonly TableColumnDef[] = [
  { key: 'actions', defaultWidth: 52, hideable: false },
  { key: 'index', defaultWidth: 48, fixed: true },
  { key: 'loanNumber', label: 'Loan No.', defaultWidth: 125, minWidth: 90 },
  { key: 'customerName', label: 'Customer', defaultWidth: 200, minWidth: 120 },
  { key: 'principal', label: 'Principal', defaultWidth: 115, minWidth: 85 },
  { key: 'collected', label: 'Collected', defaultWidth: 115, minWidth: 85 },
  { key: 'balance', label: 'Balance', defaultWidth: 115, minWidth: 85 },
  { key: 'dailyDue', label: 'Daily Due', defaultWidth: 105, minWidth: 80 },
  { key: 'startDate', label: 'Start', defaultWidth: 110, minWidth: 85 },
  { key: 'endDate', label: 'End', defaultWidth: 110, minWidth: 85 },
  { key: 'progress', label: 'Progress', defaultWidth: 120, minWidth: 85 },
  { key: 'statusLabel', label: 'Status', defaultWidth: 115, minWidth: 85 }
];

function formatDate(value?: string): { label: string; timestamp: number } {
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

function resolveLoanStatus(loan: LoanApiRecord): { label: string; tone: LoanStatusTone } {
  if (loan.isClosed) {
    return { label: 'Closed', tone: 'closed' };
  }
  const raw: unknown = loan.status;
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'green') return { label: 'Green', tone: 'green' };
    if (normalized === 'yellow') return { label: 'Yellow', tone: 'yellow' };
    if (normalized === 'red') return { label: 'Red', tone: 'red' };
    if (normalized === 'closed') return { label: 'Closed', tone: 'closed' };
  } else if (typeof raw === 'number') {
    if (raw === 0) return { label: 'Green', tone: 'green' };
    if (raw === 1) return { label: 'Yellow', tone: 'yellow' };
    if (raw === 2) return { label: 'Red', tone: 'red' };
  }
  return { label: 'Active', tone: 'green' };
}

@Component({
  selector: 'app-loans-list',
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
  templateUrl: './loans-list.component.html',
  styleUrl: './loans-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoansListComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly entityDrawer = inject(EntityDrawerService);
  readonly colLayout = new TableLayoutController('loans-list', LOAN_TABLE_COLUMNS, inject(TableLayoutService));

  constructor() {
    this.destroyRef.onDestroy(() => this.colLayout.destroy());
  }

  openLoanDrawer(loanId: number, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    event?.preventDefault();
    this.entityDrawer.openLoan(loanId);
  }

  openCustomerDrawer(customerId: number, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    event?.preventDefault();
    this.entityDrawer.openCustomer(customerId);
  }

  readonly viewport = viewChild(CdkVirtualScrollViewport);

  private customerIdFilterValue: number | null | undefined = undefined;
  readonly customerIdFilter = signal<number | null>(null);

  readonly isLoading = signal(true);
  readonly isLoadingMore = signal(false);
  readonly hasError = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly allRows = signal<LoanRowVM[]>([]);
  readonly totalServerCount = signal<number | null>(null);
  readonly currentPage = signal(0);
  readonly hasMore = signal(false);
  readonly usingPagedEndpoint = signal(false);

  private activeLoadSub: Subscription | null = null;
  private viewportScrollSub: Subscription | null = null;

  readonly totalCount = computed(() => {
    const serverTotal = this.totalServerCount();
    return this.usingPagedEndpoint() && serverTotal !== null ? serverTotal : this.allRows().length;
  });

  readonly statusOptions: readonly string[] = ['Any', 'Green', 'Yellow', 'Red', 'Active', 'Closed'];
  readonly loanNumberFilter = signal('');
  readonly customerNameFilter = signal('');
  readonly statusFilter = signal('');

  readonly sortKey = signal<LoanSortKey>('loanNumber');
  readonly sortDir = signal<SortDirection>('asc');

  readonly hasActiveFilters = computed(() =>
    Boolean(
      this.loanNumberFilter().trim() ||
      this.customerNameFilter().trim() ||
      this.statusFilter().trim()
    )
  );

  readonly filteredRows = computed(() => {
    const loanQuery = this.loanNumberFilter().trim().toLowerCase();
    const customerQuery = this.customerNameFilter().trim().toLowerCase();
    const statusRaw = this.statusFilter().trim().toLowerCase();
    const statusQuery = !statusRaw || statusRaw === 'any' || statusRaw === 'all' ? '' : statusRaw;

    const filtered = this.allRows().filter(row => {
      const matchesLoan = !loanQuery || row.loanNumber.toLowerCase().includes(loanQuery);
      const matchesCustomer = !customerQuery || row.customerName.toLowerCase().includes(customerQuery);
      const matchesStatus = !statusQuery ||
        (statusQuery === 'active'
          ? !row.isClosed
          : row.statusLabel.toLowerCase().includes(statusQuery));
      return matchesLoan && matchesCustomer && matchesStatus;
    });

    const key = this.sortKey();
    const multiplier = this.sortDir() === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      switch (key) {
        case 'loanNumber':
          return a.loanNumber.localeCompare(b.loanNumber) * multiplier;
        case 'customerName':
          return a.customerName.localeCompare(b.customerName) * multiplier;
        case 'principal':
          return (a.principal - b.principal) * multiplier;
        case 'collected':
          return (a.collected - b.collected) * multiplier;
        case 'balance':
          return (a.balance - b.balance) * multiplier;
        case 'dailyDue':
          return (a.dailyDue - b.dailyDue) * multiplier;
        case 'startDate':
          return (a.startTimestamp - b.startTimestamp) * multiplier;
        case 'endDate':
          return (a.endTimestamp - b.endTimestamp) * multiplier;
        case 'statusLabel':
          return a.statusLabel.localeCompare(b.statusLabel) * multiplier;
      }
    });
  });

  readonly totalOutstandingFormatted = computed(() => {
    const total = this.filteredRows().reduce((sum, row) => sum + row.balance, 0);
    return INR_FORMAT.format(total);
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.activeLoadSub?.unsubscribe();
      this.viewportScrollSub?.unsubscribe();
    });
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const customerId = Number(params.get('customerId'));
        const nextFilter = Number.isInteger(customerId) && customerId > 0 ? customerId : null;
        if (nextFilter !== this.customerIdFilterValue) {
          this.customerIdFilterValue = nextFilter;
          this.customerIdFilter.set(nextFilter);
          this.loadLoans();
        }
      });
  }

  onViewportScroll(index: number): void {
    if (!this.usingPagedEndpoint() || !this.hasMore() || this.isLoadingMore() || this.isLoading()) {
      return;
    }
    if (this.hasActiveFilters()) {
      return;
    }
    if (index + LOANS_LOAD_MORE_THRESHOLD >= this.allRows().length) {
      this.loadNextPage();
    }
  }

  loadLoans(): void {
    this.activeLoadSub?.unsubscribe();
    this.isLoading.set(true);
    this.isLoadingMore.set(false);
    this.hasError.set(false);
    this.errorMessage.set(null);
    this.currentPage.set(0);
    this.hasMore.set(false);
    this.totalServerCount.set(null);
    this.usingPagedEndpoint.set(false);

    const customerId = this.customerIdFilter();
    let params = new HttpParams()
      .set('page', '1')
      .set('pageSize', String(LOANS_PAGE_SIZE));
    if (customerId) {
      params = params.set('customerId', String(customerId));
    }

    this.activeLoadSub = this.http
      .get<PagedLoansResponse>(`${this.config.rootUrl}/api/loans/paged`, { params })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          const items = Array.isArray(response?.items) ? response.items : [];
          this.usingPagedEndpoint.set(true);
          this.totalServerCount.set(typeof response?.totalCount === 'number' ? response.totalCount : items.length);
          this.currentPage.set(typeof response?.page === 'number' ? response.page : 1);
          this.hasMore.set(Boolean(response?.hasMore));
          this.allRows.set(items.map(loan => this.toRowVM(loan)));
          this.isLoading.set(false);
          this.resetScroll();
          this.bindViewportScroll();
        },
        error: (err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 404) {
            this.loadAllLoansFallback(customerId);
            return;
          }
          const serverMessage = (err as { error?: { message?: string } })?.error?.message;
          this.isLoading.set(false);
          this.hasError.set(true);
          this.errorMessage.set(
            typeof serverMessage === 'string' && serverMessage
              ? serverMessage
              : 'Failed to load loan records. Please verify your connection.'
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
    const customerId = this.customerIdFilter();
    let params = new HttpParams()
      .set('page', String(nextPage))
      .set('pageSize', String(LOANS_PAGE_SIZE));
    if (customerId) {
      params = params.set('customerId', String(customerId));
    }

    this.http
      .get<PagedLoansResponse>(`${this.config.rootUrl}/api/loans/paged`, { params })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          const items = Array.isArray(response?.items) ? response.items : [];
          const existingIds = new Set(this.allRows().map(row => row.loanId));
          const appended = items
            .map(loan => this.toRowVM(loan))
            .filter(row => row.loanId === 0 || !existingIds.has(row.loanId));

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

  private loadAllLoansFallback(customerId: number | null): void {
    this.activeLoadSub = loanGetAll(this.http, this.config.rootUrl, customerId ? { customerId } : undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const loans = await parseBlobJson<LoanApiRecord[]>(response.body, []);
          this.usingPagedEndpoint.set(false);
          this.totalServerCount.set(loans.length);
          this.hasMore.set(false);
          this.allRows.set(loans.map(loan => this.toRowVM(loan)));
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
              : 'Failed to load loan records. Please verify your connection.'
          );
        }
      });
  }

  private toRowVM(loan: LoanApiRecord): LoanRowVM {
    const principal = loan.loanAmount ?? 0;
    const collected = loan.totalCollected ?? 0;
    const balance = loan.balanceAmount ?? 0;
    const dailyDue = loan.dailyDueAmount ?? 0;
    const start = formatDate(loan.startDate);
    const end = formatDate(loan.expectedEndDate);
    const status = resolveLoanStatus(loan);
    const hasProgress =
      typeof loan.daysElapsed === 'number' &&
      typeof loan.tenureDays === 'number' &&
      loan.tenureDays > 0;

    return {
      loanId: loan.loanId ?? 0,
      loanNumber: loan.loanNumber || 'N/A',
      customerId: loan.customerId ?? loan.customer?.customerId ?? null,
      customerName: (loan as Loan & { customerName?: string }).customerName || loan.customer?.fullName || 'N/A',
      principal,
      principalFormatted: INR_FORMAT.format(principal),
      collected,
      collectedFormatted: INR_FORMAT.format(collected),
      balance,
      balanceFormatted: INR_FORMAT.format(balance),
      dailyDue,
      dailyDueFormatted: INR_FORMAT.format(dailyDue),
      startDate: start.label,
      startTimestamp: start.timestamp,
      endDate: end.label,
      endTimestamp: end.timestamp,
      statusLabel: status.label,
      statusTone: status.tone,
      dayProgress: hasProgress ? `Day ${loan.daysElapsed}/${loan.tenureDays}` : '',
      isClosed: Boolean(loan.isClosed)
    };
  }

  onTextFilterInput(column: 'loanNumberFilter' | 'customerNameFilter', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this[column].set(value);
    this.resetScroll();
  }

  onStatusFilterInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.statusFilter.set(value.trim() === 'Any' ? '' : value);
    this.resetScroll();
  }

  onStatusFilterSelected(event: MatAutocompleteSelectedEvent): void {
    const value = String(event.option.value ?? '');
    this.statusFilter.set(value.trim() === 'Any' ? '' : value);
    this.resetScroll();
  }

  toggleSort(key: LoanSortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
    this.resetScroll();
  }

  resetFilters(): void {
    this.loanNumberFilter.set('');
    this.customerNameFilter.set('');
    this.statusFilter.set('');
    this.resetScroll();
  }

  clearCustomerFilter(): void {
    void this.router.navigate(['/loans']);
  }

  trackByLoanId(index: number, row: LoanRowVM): number {
    return row.loanId || index;
  }

  async openCreateLoanDialog(): Promise<void> {
    const { LoanCreateComponent } = await import('../loan-create/loan-create.component');
    const dialogRef = this.dialog.open(LoanCreateComponent, {
      width: '860px',
      maxWidth: '96vw',
      disableClose: true
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (result === true) {
          this.loadLoans();
        }
      });
  }

  private resetScroll(): void {
    this.viewport()?.scrollToIndex(0);
  }
}

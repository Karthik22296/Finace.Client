import {
  Component,
  OnInit,
  inject,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  DestroyRef,
  signal,
  computed
} from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatTabsModule, MatTabChangeEvent } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiConfiguration } from '../../../api/api-configuration';
import { reportsCustomerLedger } from '../../../api/fn/reports/reports-customer-ledger';
import { reportsHighRisk } from '../../../api/fn/reports/reports-high-risk';
import { reportsDailyCollection } from '../../../api/fn/reports/reports-daily-collection';
import { reportsPending } from '../../../api/fn/reports/reports-pending';
import { reportsLoanSummary } from '../../../api/fn/reports/reports-loan-summary';
import { reportsCollector } from '../../../api/fn/reports/reports-collector';
import { branchGetAll } from '../../../api/fn/branch/branch-get-all';
import { Branch } from '../../../api/models/branch';
import { parseBlobJson } from '../../shared/utils/api-response.util';
import { downloadBlob } from '../../shared/utils/download.util';
import { ToastService } from '../../core/services/toast.service';
import { EntityDrawerService } from '../../core/services/entity-drawer.service';
import { PageBreadcrumbComponent } from '../../shared/components/page-breadcrumb.component';
import { SkeletonTableComponent } from '../../shared/components/skeleton';
import { EodHandoverCalculatorComponent } from './eod-handover-calculator.component';

export interface PendingReportRow {
  loanId: number;
  loanNumber: string;
  customerCode: string;
  customerName: string;
  mobileNumber: string;
  loanAmount: number;
  totalCollected: number;
  balanceAmount: number;
  daysElapsed: number;
  status: string;
}

export interface LoanSummaryReportRow {
  loanId: number;
  loanNumber: string;
  customerCode: string;
  customerName: string;
  branchName: string;
  loanAmount: number;
  dailyDueAmount: number;
  totalCollected: number;
  balanceAmount: number;
  daysElapsed: number;
  status: string;
  isClosed: boolean;
  startDate: string;
  expectedEndDate: string;
}

export interface CollectorReportRow {
  collectorId: string;
  collectorName: string;
  collectionCount: number;
  totalCollected: number;
  approvedCount: number;
  pendingCount: number;
}

interface StatusPresentation {
  label: string;
  cssClass: string;
}

export interface PendingReportViewRow extends PendingReportRow {
  customerId: number | null;
  statusLabel: string;
  statusCssClass: string;
}

export interface LoanSummaryViewRow extends LoanSummaryReportRow {
  customerId: number | null;
  statusLabel: string;
  statusCssClass: string;
}

export type ClosedStateFilter = 'all' | 'active' | 'closed';

interface StatusOption {
  value: string;
  label: string;
}

function parseCustomerId(code: string | number | undefined): number | null {
  const id = Number(code);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function mapLoanStatus(status: string | undefined, isClosed = false): StatusPresentation {
  if (isClosed) {
    return { label: 'Closed', cssClass: 'status-pill--closed' };
  }
  const normalized = (status ?? '').trim().toLowerCase();
  if (normalized === 'red' || normalized === 'npa' || normalized === '2') {
    return { label: 'NPA', cssClass: 'status-pill--danger' };
  }
  if (normalized === 'yellow' || normalized === 'overdue' || normalized === '1') {
    return { label: 'Overdue', cssClass: 'status-pill--warning' };
  }
  return { label: 'Active', cssClass: 'status-pill--success' };
}

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    EodHandoverCalculatorComponent,
    CommonModule,
    FormsModule,
    CurrencyPipe,
    DatePipe,
    MatTabsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatSelectModule,
    MatIconModule,
    MatProgressSpinnerModule,
    SkeletonTableComponent
  ],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReportsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly toast = inject(ToastService);
  private readonly entityDrawer = inject(EntityDrawerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly statusOptions: readonly StatusOption[] = [
    { value: '', label: 'All Statuses' },
    { value: 'Green', label: 'Active (Green)' },
    { value: 'Yellow', label: 'Overdue (Yellow)' },
    { value: 'Red', label: 'NPA (Red)' }
  ];

  private readonly loadedTabs = new Set<string>();

  branches: Array<{ id: number; name: string }> = [];
  isLedgerLoading = false;
  isHighRiskLoading = false;
  isDailyCollectionLoading = false;

  ledgerForm = {
    customerId: null as number | null,
    fromDate: null as Date | null,
    toDate: null as Date | null
  };

  dailyCollectionForm = { date: new Date(), branchId: null as number | null };
  highRiskForm = { branchId: null as number | null };

  // Pending Collections report state
  pendingBranchId = signal<number | null>(null);
  pendingStatus = signal<string>('');
  pendingRows = signal<PendingReportRow[]>([]);
  isPendingLoading = signal<boolean>(false);
  pendingError = signal<string>('');
  hasLoadedPending = signal<boolean>(false);

  readonly pendingViewRows = computed<PendingReportViewRow[]>(() =>
    this.pendingRows().map(row => {
      const presentation = mapLoanStatus(row.status);
      return {
        ...row,
        customerId: parseCustomerId(row.customerCode),
        statusLabel: presentation.label,
        statusCssClass: presentation.cssClass
      };
    })
  );

  readonly pendingSummary = computed(() => {
    const rows = this.pendingRows();
    return {
      count: rows.length,
      totalLoanAmount: rows.reduce((sum, row) => sum + (row.loanAmount ?? 0), 0),
      totalCollected: rows.reduce((sum, row) => sum + (row.totalCollected ?? 0), 0),
      totalBalance: rows.reduce((sum, row) => sum + (row.balanceAmount ?? 0), 0)
    };
  });

  // Loan Summary report state
  loanSummaryBranchId = signal<number | null>(null);
  loanSummaryClosedState = signal<ClosedStateFilter>('all');
  loanSummaryStatus = signal<string>('');
  loanSummaryRows = signal<LoanSummaryReportRow[]>([]);
  isLoanSummaryLoading = signal<boolean>(false);
  loanSummaryError = signal<string>('');
  hasLoadedLoanSummary = signal<boolean>(false);

  readonly loanSummaryViewRows = computed<LoanSummaryViewRow[]>(() =>
    this.loanSummaryRows().map(row => {
      const presentation = mapLoanStatus(row.status, row.isClosed);
      return {
        ...row,
        customerId: parseCustomerId(row.customerCode),
        statusLabel: presentation.label,
        statusCssClass: presentation.cssClass
      };
    })
  );

  readonly loanSummaryTotals = computed(() => {
    const rows = this.loanSummaryRows();
    return {
      count: rows.length,
      totalPrincipal: rows.reduce((sum, row) => sum + (row.loanAmount ?? 0), 0),
      totalCollected: rows.reduce((sum, row) => sum + (row.totalCollected ?? 0), 0),
      totalOutstanding: rows.reduce((sum, row) => sum + (row.balanceAmount ?? 0), 0)
    };
  });

  // Collector & EOD Handover report state
  collectorFromDate = signal<Date | null>(new Date());
  collectorToDate = signal<Date | null>(new Date());
  collectorBranchId = signal<number | null>(null);
  collectorRows = signal<CollectorReportRow[]>([]);
  isCollectorLoading = signal<boolean>(false);
  collectorError = signal<string>('');
  hasLoadedCollector = signal<boolean>(false);
  selectedCollectorId = signal<string | null>(null);

  readonly collectorTotals = computed(() => {
    const rows = this.collectorRows();
    return {
      collectorCount: rows.length,
      collectionCount: rows.reduce((sum, row) => sum + (row.collectionCount ?? 0), 0),
      approvedCount: rows.reduce((sum, row) => sum + (row.approvedCount ?? 0), 0),
      pendingCount: rows.reduce((sum, row) => sum + (row.pendingCount ?? 0), 0),
      totalCollected: rows.reduce((sum, row) => sum + (row.totalCollected ?? 0), 0)
    };
  });

  readonly activeCollector = computed<CollectorReportRow | null>(() => {
    const selectedId = this.selectedCollectorId();
    if (!selectedId) return null;
    return this.collectorRows().find(row => row.collectorId === selectedId) ?? null;
  });

  readonly handoverExpectedCash = computed<number>(() =>
    this.activeCollector()?.totalCollected ?? this.collectorTotals().totalCollected
  );

  readonly handoverCollectorName = computed<string>(() =>
    this.activeCollector()?.collectorName ?? ''
  );

  readonly handoverBranchLabel = computed<string>(() => {
    const branchId = this.collectorBranchId();
    if (branchId === null) return 'All branches';
    return this.branches.find(branch => branch.id === branchId)?.name ?? `Branch #${branchId}`;
  });

  readonly handoverDateRangeLabel = computed<string>(() => {
    const from = this.collectorFromDate();
    const to = this.collectorToDate();
    if (!from || !to) return '';
    const fromText = this.toLocalDateString(from);
    const toText = this.toLocalDateString(to);
    return fromText === toText ? fromText : `${fromText} to ${toText}`;
  });

  ngOnInit(): void {
    this.loadBranches();
  }

  onTabChange(event: MatTabChangeEvent): void {
    const label = event.tab.textLabel;
    if (this.loadedTabs.has(label)) return;
    if (label === 'Pending Collections') {
      this.loadPendingReport();
    } else if (label === 'Loan Summary') {
      this.loadLoanSummaryReport();
    } else if (label === 'Collector & EOD Handover') {
      this.loadCollectorReport();
    }
  }

  openLoanDrawer(loanId: number, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    if (!Number.isInteger(loanId) || loanId <= 0) return;
    event?.preventDefault();
    this.entityDrawer.openLoan(loanId);
  }

  openCustomerDrawer(customerId: number | string | null | undefined, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    const id = parseCustomerId(customerId ?? undefined);
    if (id === null) return;
    event?.preventDefault();
    this.entityDrawer.openCustomer(id);
  }

  loadPendingReport(): void {
    this.loadedTabs.add('Pending Collections');
    this.isPendingLoading.set(true);
    this.pendingError.set('');

    const status = this.pendingStatus().trim();
    reportsPending(this.http, this.config.rootUrl, {
      branchId: this.pendingBranchId(),
      status: status || null
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const rows = await parseBlobJson<PendingReportRow[]>(response.body, []);
          this.pendingRows.set(Array.isArray(rows) ? rows : []);
          this.hasLoadedPending.set(true);
          this.isPendingLoading.set(false);
          this.cdr.markForCheck();
        },
        error: () => {
          this.pendingRows.set([]);
          this.pendingError.set('Unable to load pending collections report.');
          this.hasLoadedPending.set(true);
          this.isPendingLoading.set(false);
          this.toast.error('Unable to load pending collections report.');
          this.cdr.markForCheck();
        }
      });
  }

  loadLoanSummaryReport(): void {
    this.loadedTabs.add('Loan Summary');
    this.isLoanSummaryLoading.set(true);
    this.loanSummaryError.set('');

    const closedState = this.loanSummaryClosedState();
    const isClosed = closedState === 'all' ? null : closedState === 'closed';
    const status = this.loanSummaryStatus().trim();

    reportsLoanSummary(this.http, this.config.rootUrl, {
      branchId: this.loanSummaryBranchId(),
      isClosed,
      status: status || null
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const rows = await parseBlobJson<LoanSummaryReportRow[]>(response.body, []);
          this.loanSummaryRows.set(Array.isArray(rows) ? rows : []);
          this.hasLoadedLoanSummary.set(true);
          this.isLoanSummaryLoading.set(false);
          this.cdr.markForCheck();
        },
        error: () => {
          this.loanSummaryRows.set([]);
          this.loanSummaryError.set('Unable to load loan summary report.');
          this.hasLoadedLoanSummary.set(true);
          this.isLoanSummaryLoading.set(false);
          this.toast.error('Unable to load loan summary report.');
          this.cdr.markForCheck();
        }
      });
  }

  loadCollectorReport(): void {
    const fromDate = this.collectorFromDate();
    const toDate = this.collectorToDate();
    if (!fromDate || !toDate) {
      this.toast.error('Please select both start and end dates.');
      return;
    }
    if (fromDate > toDate) {
      this.toast.error('Start date cannot be after the end date.');
      return;
    }

    this.loadedTabs.add('Collector & EOD Handover');
    this.isCollectorLoading.set(true);
    this.collectorError.set('');

    reportsCollector(this.http, this.config.rootUrl, {
      fromDate: this.toLocalDateString(fromDate),
      toDate: this.toLocalDateString(toDate),
      branchId: this.collectorBranchId()
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const rows = await parseBlobJson<CollectorReportRow[]>(response.body, []);
          const safeRows = Array.isArray(rows) ? rows : [];
          this.collectorRows.set(safeRows);
          const selectedId = this.selectedCollectorId();
          if (selectedId && !safeRows.some(row => row.collectorId === selectedId)) {
            this.selectedCollectorId.set(null);
          }
          this.hasLoadedCollector.set(true);
          this.isCollectorLoading.set(false);
          this.cdr.markForCheck();
        },
        error: () => {
          this.collectorRows.set([]);
          this.selectedCollectorId.set(null);
          this.collectorError.set('Unable to load collector report.');
          this.hasLoadedCollector.set(true);
          this.isCollectorLoading.set(false);
          this.toast.error('Unable to load collector report.');
          this.cdr.markForCheck();
        }
      });
  }

  reconcileCollector(row: CollectorReportRow): void {
    this.selectedCollectorId.set(row.collectorId);
  }

  clearSelectedCollector(): void {
    this.selectedCollectorId.set(null);
  }

  private loadBranches(): void {
    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const branches = await parseBlobJson<Branch[]>(response.body, []);
          this.branches = branches
            .filter(branch => branch.isActive !== false && branch.branchId !== undefined)
            .map(branch => ({ id: branch.branchId!, name: branch.branchName }));
          this.cdr.markForCheck();
        },
        error: () => this.toast.error('Unable to load branch filters.')
      });
  }

  private toLocalDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  downloadCustomerLedger(): void {
    const { customerId, fromDate, toDate } = this.ledgerForm;
    if (!customerId || customerId <= 0) {
      this.toast.error('Enter a valid Customer ID.');
      return;
    }
    if (fromDate && toDate && fromDate > toDate) {
      this.toast.error('Start date cannot be after the end date.');
      return;
    }

    this.isLedgerLoading = true;
    reportsCustomerLedger(this.http, this.config.rootUrl, {
      customerId,
      fromDate: fromDate ? this.toLocalDateString(fromDate) : null,
      toDate: toDate ? this.toLocalDateString(toDate) : null
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (res.body) downloadBlob(res.body, `Customer_Ledger_${customerId}.pdf`);
        else this.toast.error('The report returned no file.');
        this.isLedgerLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.error('Error generating customer ledger report.');
        this.isLedgerLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  downloadHighRisk(): void {
    this.isHighRiskLoading = true;
    reportsHighRisk(this.http, this.config.rootUrl, {
      branchId: this.highRiskForm.branchId
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (res.body) downloadBlob(res.body, 'High_Risk_Defaulters.pdf');
        else this.toast.error('The report returned no file.');
        this.isHighRiskLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.error('Error generating high-risk report.');
        this.isHighRiskLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  downloadDailyCollection(): void {
    if (!this.dailyCollectionForm.date) {
      this.toast.error('Please select a date.');
      return;
    }

    const date = this.toLocalDateString(this.dailyCollectionForm.date);
    this.isDailyCollectionLoading = true;
    reportsDailyCollection(this.http, this.config.rootUrl, {
      date,
      branchId: this.dailyCollectionForm.branchId
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (res.body) downloadBlob(res.body, `Daily_Collection_${date}.pdf`);
        else this.toast.error('The report returned no file.');
        this.isDailyCollectionLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.error('Error generating daily collection report.');
        this.isDailyCollectionLoading = false;
        this.cdr.markForCheck();
      }
    });
  }
}

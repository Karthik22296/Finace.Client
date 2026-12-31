import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ApiConfiguration } from '../../../api/api-configuration';
import { reminderGetReminders } from '../../../api/fn/reminder/reminder-get-reminders';
import { reminderToggleComplete } from '../../../api/fn/reminder/reminder-toggle-complete';
import { ReminderDto } from '../../../api/models';
import { MANAGE_COLLECTIONS_AND_REPORTS_ROLES, formatRoleLabel } from '../../core/constants/roles';
import { AuthService } from '../../core/services/auth.service';
import { CompanyConfigService } from '../../core/services/company-config.service';
import { PageBreadcrumbComponent } from '../../shared/components/page-breadcrumb.component';
import { SkeletonListComponent, SkeletonTableComponent } from '../../shared/components/skeleton';

export type CashflowRange = 'today' | '7d' | '30d' | 'all';

export interface CollectorCashflowRow {
  collectorId: string;
  collectorName: string;
  entriesCount: number;
  collectedAmount: number;
  pendingCount: number;
}

export interface BranchCashflowRow {
  branchId: number;
  branchName: string;
  activeLoansCount: number;
  loansGivenCount: number;
  givenAmount: number;
  expectedDue: number;
  collectedAmount: number;
  shortfall: number;
  collectionPct: number;
  outstandingBalance: number;
  pendingVerificationsCount: number;
  eodHandoverStatus?: 'Pending' | 'Verified' | 'None' | string | null;
  eodHandoverAmount?: number | null;
  collectors: CollectorCashflowRow[];
}

export interface DailyCashflowRow {
  date: string;
  loansGivenCount: number;
  givenAmount: number;
  entriesCount: number;
  collectedAmount: number;
  netCashFlow: number;
}

export interface CashflowTotals {
  givenAmount: number;
  loansGivenCount: number;
  collectedAmount: number;
  approvedCollectedAmount: number;
  pendingCollectedAmount: number;
  previousCollected?: number | null;
  previousDisbursed?: number | null;
  collectedDelta?: number | null;
  disbursedDelta?: number | null;
  approvedCollected?: number | null;
  pendingCollected?: number | null;
  expectedDue: number;
  shortfall: number;
  collectionPct: number;
  netCashFlow: number;
  outstandingBalance: number;
  activeLoansCount: number;
  pendingVerificationsCount: number;
  overdueLoansCount: number;
  missedVisitsCount: number;
}

export interface CashflowSummaryResponse {
  range: CashflowRange;
  fromDate: string;
  toDate: string;
  generatedAtUtc: string;
  totals: CashflowTotals;
  branches: BranchCashflowRow[];
  daily: DailyCashflowRow[];
}

const INR_FORMAT = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

const DAY_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});

const TIME_FORMAT = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true
});

export function formatInr(value: number | null | undefined): string {
  return INR_FORMAT.format(value ?? 0);
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    CommonModule,
    RouterLink,
    MatIconModule,
    MatCardModule,
    MatButtonModule,
    MatSnackBarModule,
    MatDialogModule,
    SkeletonListComponent,
    SkeletonTableComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DashboardComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly authService = inject(AuthService);
  private readonly companyConfig = inject(CompanyConfigService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly rangeOptions: readonly { value: CashflowRange; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: '7d', label: '7D' },
    { value: '30d', label: '30D' },
    { value: 'all', label: 'All' }
  ];

  readonly selectedRange = signal<CashflowRange>('today');
  readonly isLoading = signal(true);
  readonly hasDashboardError = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly summary = signal<CashflowSummaryResponse | null>(null);
  readonly expandedBranchId = signal<number | null>(null);

  readonly isRemindersLoading = signal(true);
  readonly remindersError = signal(false);
  readonly reminders = signal<ReminderDto[]>([]);

  readonly greeting = signal('');
  readonly userName = signal('');
  readonly todayFormatted = signal('');

  readonly totals = computed<CashflowTotals>(() => this.summary()?.totals ?? {
    givenAmount: 0,
    loansGivenCount: 0,
    collectedAmount: 0,
    approvedCollectedAmount: 0,
    pendingCollectedAmount: 0,
    expectedDue: 0,
    shortfall: 0,
    collectionPct: 0,
    netCashFlow: 0,
    outstandingBalance: 0,
    activeLoansCount: 0,
    pendingVerificationsCount: 0,
    overdueLoansCount: 0,
    missedVisitsCount: 0
  });

  readonly branches = computed<BranchCashflowRow[]>(() => this.summary()?.branches ?? []);
  readonly dailyRows = computed<DailyCashflowRow[]>(() => this.summary()?.daily ?? []);

  readonly lastUpdatedLabel = computed(() => {
    const raw = this.summary()?.generatedAtUtc;
    if (!raw) return '';
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? '' : TIME_FORMAT.format(date);
  });

  readonly companySubtitle = computed(() => {
    const name = this.companyConfig.settings()?.companyName?.trim();
    const count = this.branches().length;
    const branchLabel = count === 1 ? '1 branch' : `${count} branches`;
    return name ? `${name} · ${branchLabel}` : `Cash-flow overview across ${branchLabel}`;
  });

  readonly hasAttentionItems = computed(() => {
    const t = this.totals();
    return t.pendingVerificationsCount > 0 || t.overdueLoansCount > 0 || t.missedVisitsCount > 0;
  });

  get canManageCollectionsAndReports(): boolean {
    return this.authService.hasAnyRole(MANAGE_COLLECTIONS_AND_REPORTS_ROLES);
  }

  ngOnInit(): void {
    const h = new Date().getHours();
    this.greeting.set(h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening');
    const role = this.authService.getRole();
    const sessionUser = this.authService.currentUser();
    this.userName.set(sessionUser?.fullName || formatRoleLabel(role));
    this.todayFormatted.set(
      new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      })
    );

    this.loadDashboardData();
    this.loadReminders();
  }

  setRange(range: CashflowRange): void {
    if (this.selectedRange() === range) return;
    this.selectedRange.set(range);
    this.expandedBranchId.set(null);
    this.loadDashboardData();
  }

  loadDashboardData(): void {
    this.isLoading.set(true);
    this.hasDashboardError.set(false);
    this.errorMessage.set(null);

    const params = new HttpParams().set('range', this.selectedRange());
    this.http
      .get<CashflowSummaryResponse>(`${this.config.rootUrl}/api/reports/cashflow-summary`, { params })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: data => {
          this.summary.set(data);
          this.isLoading.set(false);
        },
        error: () => {
          this.hasDashboardError.set(true);
          this.errorMessage.set('Unable to load cash-flow summary.');
          this.isLoading.set(false);
          this.snackBar.open('Failed to load dashboard metrics.', 'Close', { duration: 3000 });
        }
      });
  }

  loadReminders(): void {
    this.isRemindersLoading.set(true);
    reminderGetReminders(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.remindersError.set(false);
          this.isRemindersLoading.set(false);
          this.reminders.set(res.body || []);
        },
        error: () => {
          this.reminders.set([]);
          this.remindersError.set(true);
          this.isRemindersLoading.set(false);
        }
      });
  }

  toggleBranch(branchId: number): void {
    this.expandedBranchId.update(current => (current === branchId ? null : branchId));
  }

  deltaPeriodLabel(): string {
    switch (this.selectedRange()) {
      case 'today':
        return 'vs yesterday';
      case '7d':
        return 'vs prior 7d';
      case '30d':
        return 'vs prior 30d';
      default:
        return '';
    }
  }

  handoverPillClass(status: string | null | undefined): string {
    switch ((status ?? '').toLowerCase()) {
      case 'verified':
        return 'status-pill status-pill--green';
      case 'pending':
      case 'submitted':
        return 'status-pill status-pill--warning';
      default:
        return 'status-pill status-pill--neutral';
    }
  }

  formatCurrency(value: number | null | undefined): string {
    return formatInr(value);
  }

  formatSignedCurrency(value: number | null | undefined): string {
    const amount = value ?? 0;
    if (amount > 0) return `+${formatInr(amount)}`;
    return formatInr(amount);
  }

  formatDayLabel(isoDate: string): string {
    const date = new Date(`${isoDate}T00:00:00`);
    return Number.isNaN(date.getTime()) ? isoDate : DAY_FORMAT.format(date);
  }

  onKpiClick(route: string, queryParams?: Record<string, string | number>): void {
    void this.router.navigate([route], queryParams ? { queryParams } : undefined);
  }

  onReminderClick(reminder: ReminderDto): void {
    if (reminder.id === undefined) return;
    reminderToggleComplete(this.http, this.config.rootUrl, { id: reminder.id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.reminders.update(list =>
            list.map(item =>
              item.id === reminder.id ? { ...item, isCompleted: !item.isCompleted } : item
            )
          );
          const done = !reminder.isCompleted;
          this.snackBar.open(
            done ? `Task completed: ${reminder.title}` : `Task reopened: ${reminder.title}`,
            'Close',
            { duration: 2500 }
          );
        },
        error: () => {
          this.snackBar.open(`Could not update ${reminder.title}. Please retry.`, 'Close', {
            duration: 3000
          });
        }
      });
  }

  openNewCustomer(): void {
    void this.router.navigate(['/customers/new']);
  }

  async openNewLoanDialog(): Promise<void> {
    const { LoanCreateComponent } = await import('../loans/loan-create/loan-create.component');
    const dialogRef = this.dialog.open(LoanCreateComponent, {
      width: '860px',
      maxWidth: '96vw',
      disableClose: true
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (result === true) {
          this.loadDashboardData();
        }
      });
  }
}

import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiConfiguration } from '../../../api/api-configuration';
import { reportsDashboardSummary } from '../../../api/fn/reports/reports-dashboard-summary';
import { reminderGetReminders } from '../../../api/fn/reminder/reminder-get-reminders';
import { reminderToggleComplete } from '../../../api/fn/reminder/reminder-toggle-complete';
import { DashboardSummaryDto, DashboardActivityDto, DashboardTrendBarDto, ReminderDto } from '../../../api/models';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { AuthService } from '../../core/services/auth.service';
import { CompanyConfigService } from '../../core/services/company-config.service';
import { EntityDrawerService } from '../../core/services/entity-drawer.service';
import { MANAGE_COLLECTIONS_AND_REPORTS_ROLES, formatRoleLabel } from '../../core/constants/roles';
import { PageBreadcrumbComponent } from '../../shared/components/page-breadcrumb.component';
import { SkeletonListComponent, SkeletonTableComponent } from '../../shared/components/skeleton';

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
  private readonly entityDrawer = inject(EntityDrawerService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  // ── Live Calculated State ─────────────────────────────────
  isLoading = true;
  hasDashboardError = false;
  totalCustomers = 0;
  totalActiveLoans = 0;
  todaysTarget = 0;
  collectedAmount = 0;
  totalPortfolioValue = 0;

  activeLoanPct = 0;
  overdueLoanPct = 0;
  npaLoanPct = 0;
  remindersError = false;
  isRemindersLoading = true;

  chartBars: DashboardTrendBarDto[] = [];
  recentActivities: DashboardActivityDto[] = [];
  reminders: ReminderDto[] = [];

  // ── Display Fields ────────────────────────────────────────
  greeting = '';
  userName = '';
  todayFormatted = '';
  donutGradient = '';

  ngOnInit(): void {
    const h = new Date().getHours();
    if (h < 12) {
      this.greeting = 'Good Morning';
    } else if (h < 17) {
      this.greeting = 'Good Afternoon';
    } else {
      this.greeting = 'Good Evening';
    }
    const role = this.authService.getRole();
    const sessionUser = this.authService.currentUser();
    this.userName = sessionUser?.fullName || formatRoleLabel(role);
    this.todayFormatted = new Date().toLocaleDateString('en-IN', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });

    this.loadDashboardData();
    this.loadReminders();
  }

  get companySubtitle(): string {
    const name = this.companyConfig.settings()?.companyName?.trim();
    return name ? `Today's overview for ${name}.` : 'Today\'s portfolio and collection overview.';
  }

  get collectionTargetPct(): number {
    if (this.todaysTarget <= 0) return 0;
    return Math.round((this.collectedAmount / this.todaysTarget) * 100);
  }

  get hasTrendData(): boolean {
    return this.chartBars.some(bar => (bar.collection ?? 0) > 0 || (bar.target ?? 0) > 0);
  }

  get canManageCollectionsAndReports(): boolean {
    return this.authService.hasAnyRole(MANAGE_COLLECTIONS_AND_REPORTS_ROLES);
  }

  trackActivity(act: DashboardActivityDto, index: number): string {
    return `${act.date ?? ''}|${act.customerId ?? ''}|${act.activity ?? ''}|${act.amount ?? ''}|${index}`;
  }

  barTooltip(bar: DashboardTrendBarDto, series: 'collection' | 'target'): string {
    const label = bar.label || 'Period';
    const pct = Math.round(bar[series] ?? 0);
    return `${label} — ${series === 'collection' ? 'Collected' : 'Target'}: ${pct}%`;
  }

  loadDashboardData(): void {
    this.isLoading = true;
    this.hasDashboardError = false;
    reportsDashboardSummary(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          const summary: DashboardSummaryDto | null = res.body || null;
          if (summary) {
            this.totalCustomers = summary.totalCustomers || 0;
            this.totalActiveLoans = summary.totalActiveLoans || 0;
            this.todaysTarget = summary.todaysTarget || 0;
            this.collectedAmount = summary.collectedAmount || 0;
            this.totalPortfolioValue = summary.totalPortfolioValue || 0;

            this.activeLoanPct = summary.activeLoanPct ?? 0;
            this.overdueLoanPct = summary.overdueLoanPct ?? 0;
            this.npaLoanPct = summary.npaLoanPct ?? 0;

            const total = this.activeLoanPct + this.overdueLoanPct + this.npaLoanPct;
            if (total > 0) {
              const activeEnd = (this.activeLoanPct / total) * 100;
              const overdueEnd = activeEnd + (this.overdueLoanPct / total) * 100;
              this.donutGradient = `conic-gradient(var(--color-success) 0% ${activeEnd}%, var(--color-warning) ${activeEnd}% ${overdueEnd}%, var(--color-danger) ${overdueEnd}% 100%)`;
            } else {
              this.donutGradient = 'conic-gradient(var(--color-border) 0% 100%)';
            }

            this.chartBars = summary.trendBars || [];
            this.recentActivities = summary.recentActivities || [];
          }
          this.isLoading = false;
          this.hasDashboardError = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          console.error('Failed to fetch dashboard summary from API', err);
          this.snackBar.open('Failed to load dashboard metrics.', 'Close', { duration: 3000 });
          this.hasDashboardError = true;
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });
  }

  loadReminders(): void {
    this.isRemindersLoading = true;
    reminderGetReminders(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.remindersError = false;
          this.isRemindersLoading = false;
          this.reminders = res.body || [];
          this.cdr.markForCheck();
        },
        error: () => {
          this.reminders = [];
          this.remindersError = true;
          this.isRemindersLoading = false;
          this.cdr.markForCheck();
        }
      });
  }

  // ── Action Handlers ───────────────────────────────────────

  openCustomerDrawer(customerId: string | number | undefined, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    const id = Number(customerId);
    if (!Number.isInteger(id) || id <= 0) return;
    event?.preventDefault();
    this.entityDrawer.openCustomer(id);
  }

  onKpiClick(type: 'customers' | 'loans' | 'collections' | 'portfolio'): void {
    const routes: Record<string, string> = {
      customers: '/customers',
      loans: '/loans',
      collections: '/collections/route',
      portfolio: '/loans'
    };
    if (routes[type]) {
      void this.router.navigate([routes[type]]);
    }
  }

  openNewCustomerDialog(): void {
    void this.router.navigate(['/customers/new']);
  }

  async openNewLoanDialog(): Promise<void> {
    const { LoanCreateComponent } = await import('../loans/loan-create/loan-create.component');
    const dialogRef = this.dialog.open(LoanCreateComponent, {
      width: '860px',
      maxWidth: '96vw',
      disableClose: true
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result === true) {
        this.loadDashboardData();
      }
    });
  }

  onReminderClick(reminder: ReminderDto): void {
    if (reminder.id === undefined) return;
    reminderToggleComplete(this.http, this.config.rootUrl, { id: reminder.id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          reminder.isCompleted = !reminder.isCompleted;
          const msg = reminder.isCompleted ? `Task completed: ${reminder.title}` : `Task reopened: ${reminder.title}`;
          this.snackBar.open(msg, 'Close', { duration: 2500 });
          this.cdr.markForCheck();
        },
        error: () => {
          this.snackBar.open(`Could not update ${reminder.title}. Please retry.`, 'Close', { duration: 3000 });
          this.cdr.markForCheck();
        }
      });
  }
}

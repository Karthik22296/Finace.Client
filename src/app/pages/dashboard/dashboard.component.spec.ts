import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from '../../core/services/auth.service';
import { CompanyConfigService } from '../../core/services/company-config.service';
import { CashflowSummaryResponse, DashboardComponent, formatInr } from './dashboard.component';

describe('DashboardComponent (Phase 1 Cash-Flow)', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let component: DashboardComponent;
  let http: HttpTestingController;
  let router: Router;
  let auth: jasmine.SpyObj<AuthService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  const rootUrl = 'https://api.example.test';

  const mockSummary: CashflowSummaryResponse = {
    range: 'today',
    fromDate: '2026-12-31',
    toDate: '2026-12-31',
    generatedAtUtc: '2026-12-31T08:15:00Z',
    totals: {
      givenAmount: 15000,
      loansGivenCount: 2,
      collectedAmount: 12000,
      approvedCollectedAmount: 10000,
      pendingCollectedAmount: 2000,
      expectedDue: 59985,
      shortfall: 47985,
      collectionPct: 20,
      netCashFlow: -3000,
      outstandingBalance: 5998500,
      activeLoansCount: 1000,
      pendingVerificationsCount: 3,
      overdueLoansCount: 2,
      missedVisitsCount: 1
    },
    branches: [
      {
        branchId: 1,
        branchName: 'Madurai Main',
        activeLoansCount: 250,
        loansGivenCount: 2,
        givenAmount: 15000,
        expectedDue: 15000,
        collectedAmount: 12000,
        shortfall: 3000,
        collectionPct: 80,
        outstandingBalance: 1500000,
        pendingVerificationsCount: 3,
        collectors: [
          {
            collectorId: 'agent-1',
            collectorName: 'Agent One',
            entriesCount: 12,
            collectedAmount: 12000,
            pendingCount: 3
          }
        ]
      }
    ],
    daily: [
      {
        date: '2026-12-31',
        loansGivenCount: 2,
        givenAmount: 15000,
        entriesCount: 12,
        collectedAmount: 12000,
        netCashFlow: -3000
      }
    ]
  };

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['getRole', 'currentUser', 'hasAnyRole']);
    auth.getRole.and.returnValue('Owner');
    auth.currentUser.and.returnValue({ fullName: 'Karthik' } as never);
    auth.hasAnyRole.and.returnValue(true);
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);

    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth },
        { provide: CompanyConfigService, useValue: { settings: () => ({ companyName: 'Daily Finance' }) } },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function flushInitial(summary: CashflowSummaryResponse = mockSummary, reminders: unknown[] = []): void {
    http.expectOne(`${rootUrl}/api/reports/cashflow-summary?range=today`).flush(summary);
    http.expectOne(`${rootUrl}/api/reminders`).flush(reminders);
    fixture.detectChanges();
  }

  it('loads today cash-flow summary by default and formats Indian rupees', () => {
    flushInitial();

    expect(component.selectedRange()).toBe('today');
    expect(component.totals().loansGivenCount).toBe(2);
    expect(component.hasAttentionItems()).toBeTrue();
    expect(formatInr(5998500)).toBe('₹59,98,500');
    expect(component.formatSignedCurrency(500)).toBe('+₹500');
    expect(component.formatSignedCurrency(-3000)).toBe('-₹3,000');
    expect(component.formatDayLabel('2026-12-31')).toContain('2026');
    expect(component.companySubtitle()).toBe('Daily Finance · 1 branch');
  });

  it('switches date ranges and skips duplicate requests', () => {
    flushInitial();

    component.setRange('today');
    http.expectNone(`${rootUrl}/api/reports/cashflow-summary?range=today`);

    component.setRange('7d');
    http.expectOne(`${rootUrl}/api/reports/cashflow-summary?range=7d`).flush({ ...mockSummary, range: '7d' });
    expect(component.selectedRange()).toBe('7d');
    expect(component.expandedBranchId()).toBeNull();
  });

  it('expands and collapses branch rows to show collector drill-down with branchId query params', () => {
    flushInitial();

    expect(component.expandedBranchId()).toBeNull();
    component.toggleBranch(1);
    fixture.detectChanges();
    expect(component.expandedBranchId()).toBe(1);

    const links = Array.from(
      fixture.nativeElement.querySelectorAll('.drilldown-actions a')
    ) as HTMLAnchorElement[];
    expect(links.length).toBe(3);
    expect(links[0].getAttribute('href')).toContain('/loans?branchId=1');
    expect(links[1].getAttribute('href')).toContain('/collections/route?branchId=1');
    expect(links[2].getAttribute('href')).toContain('/collections/verify?branchId=1');

    component.toggleBranch(1);
    expect(component.expandedBranchId()).toBeNull();
  });

  it('handles dashboard and reminders API errors cleanly', () => {
    http.expectOne(`${rootUrl}/api/reports/cashflow-summary?range=today`).flush({}, {
      status: 500,
      statusText: 'Server Error'
    });
    http.expectOne(`${rootUrl}/api/reminders`).flush([], {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.hasDashboardError()).toBeTrue();
    expect(component.remindersError()).toBeTrue();
    expect(component.isLoading()).toBeFalse();
  });

  it('toggles reminder completion and navigates on KPI clicks', () => {
    flushInitial(mockSummary, [{ id: 5, title: 'Call branch', sub: 'Check cash', time: '10:00 AM', isCompleted: false }]);

    component.onKpiClick('/collections/verify', { date: '2026-12-31' });
    expect(router.navigate).toHaveBeenCalledWith(['/collections/verify'], { queryParams: { date: '2026-12-31' } });

    component.onReminderClick(component.reminders()[0]);
    http.expectOne(`${rootUrl}/api/reminders/5/complete`).flush(new Blob(['']));
    expect(component.reminders()[0].isCompleted).toBeTrue();
  });

  it('formats delta period labels and EOD handover status pill classes', () => {
    flushInitial();
    component.selectedRange.set('today');
    expect(component.deltaPeriodLabel()).toBe('vs yesterday');
    component.selectedRange.set('7d');
    expect(component.deltaPeriodLabel()).toBe('vs prior 7d');
    component.selectedRange.set('30d');
    expect(component.deltaPeriodLabel()).toBe('vs prior 30d');
    component.selectedRange.set('all');
    expect(component.deltaPeriodLabel()).toBe('');

    expect(component.handoverPillClass('Verified')).toBe('status-pill status-pill--green');
    expect(component.handoverPillClass('Pending')).toBe('status-pill status-pill--warning');
    expect(component.handoverPillClass('Submitted')).toBe('status-pill status-pill--warning');
    expect(component.handoverPillClass('None')).toBe('status-pill status-pill--neutral');
    expect(component.handoverPillClass(null)).toBe('status-pill status-pill--neutral');
  });
});

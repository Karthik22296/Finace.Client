import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from '../../core/services/auth.service';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<DashboardComponent>>;
  let component: DashboardComponent;
  let http: HttpTestingController;
  let router: Router;
  let auth: jasmine.SpyObj<AuthService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let dialog: jasmine.SpyObj<MatDialog>;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['getRole', 'currentUser']);
    auth.getRole.and.returnValue('Collector');
    auth.currentUser.and.returnValue({ fullName: 'Asha', role: 'Collector', roles: ['Collector'] } as never);
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    TestBed.overrideComponent(DashboardComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    (component as any).snackBar = snackBar;
    (component as any).dialog = dialog;
  });

  afterEach(() => http.verify());

  function initialize(summary: any = {
    totalCustomers: 120,
    totalActiveLoans: 85,
    todaysTarget: 50000,
    collectedAmount: 21000,
    totalPortfolioValue: 800000,
    activeLoanPct: 60,
    overdueLoanPct: 30,
    npaLoanPct: 10,
    trendBars: [{ label: 'Mon', amount: 1000 }],
    recentActivities: [{ description: 'Collection recorded' }]
  }, reminders: unknown[] = [{ id: 5, title: 'Call customer', isCompleted: false }]): void {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(summary);
    http.expectOne(`${rootUrl}/api/reminders`).flush(reminders);
  }

  it('initializes the greeting, user identity and live dashboard metrics', () => {
    initialize();
    expect(component.greeting).toMatch(/^Good (Morning|Afternoon|Evening)$/);
    expect(component.userName).toBe('Asha');
    expect(component.todayFormatted.length).toBeGreaterThan(0);
    expect(component.totalCustomers).toBe(120);
    expect(component.totalActiveLoans).toBe(85);
    expect(component.todaysTarget).toBe(50000);
    expect(component.collectedAmount).toBe(21000);
    expect(component.totalPortfolioValue).toBe(800000);
    expect(component.activeLoanPct).toBe(60);
    expect(component.overdueLoanPct).toBe(30);
    expect(component.npaLoanPct).toBe(10);
    expect(component.donutGradient).toContain('conic-gradient');
    expect(component.chartBars.length).toBe(1);
    expect(component.recentActivities.length).toBe(1);
    expect(component.reminders.length).toBe(1);
    expect(component.isLoading).toBeFalse();
    expect(component.isRemindersLoading).toBeFalse();
    expect(component.hasDashboardError).toBeFalse();
  });

  it('uses role-based fallback names and calculates empty donut data', () => {
    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue('Admin');
    initialize({
      totalCustomers: 0,
      totalActiveLoans: 0,
      todaysTarget: 0,
      collectedAmount: 0,
      totalPortfolioValue: 0,
      activeLoanPct: 0,
      overdueLoanPct: 0,
      npaLoanPct: 0
    }, []);

    expect(component.userName).toBe('Administrator');
    expect(component.donutGradient).toBe('conic-gradient(#e5e5e5 0% 100%)');
    expect(component.chartBars).toEqual([]);
    expect(component.recentActivities).toEqual([]);
  });

  it('reports dashboard failures and resets loading', () => {
    component.loadDashboardData();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush({ message: 'failed' }, {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.hasDashboardError).toBeTrue();
    expect(component.isLoading).toBeFalse();
    expect(snackBar.open).toHaveBeenCalledWith('Failed to load dashboard metrics.', 'Close', { duration: 3000 });
  });

  it('handles reminder failures and clears the reminders list', () => {
    component.loadReminders();
    http.expectOne(`${rootUrl}/api/reminders`).flush([], {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.reminders).toEqual([]);
    expect(component.remindersError).toBeTrue();
    expect(component.isRemindersLoading).toBeFalse();
  });

  it('allows only Admin and Manager to manage collections and reports', () => {
    auth.currentUser.and.returnValue({ roles: ['Collector'], role: 'Collector' } as never);
    expect(component.canManageCollectionsAndReports).toBeFalse();

    auth.currentUser.and.returnValue({ roles: ['Manager'] } as never);
    expect(component.canManageCollectionsAndReports).toBeTrue();

    auth.currentUser.and.returnValue({ roles: [], role: 'Admin' } as never);
    expect(component.canManageCollectionsAndReports).toBeTrue();
  });

  it('navigates to each KPI destination and ignores unknown runtime values', () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.onKpiClick('customers');
    component.onKpiClick('loans');
    component.onKpiClick('collections');
    component.onKpiClick('portfolio');
    expect(navigate).toHaveBeenCalledWith(['/customers']);
    expect(navigate).toHaveBeenCalledWith(['/loans']);
    expect(navigate).toHaveBeenCalledWith(['/collections/route']);
    expect(navigate).toHaveBeenCalledTimes(4);

    component.openNewCustomerDialog();
    expect(navigate).toHaveBeenCalledWith(['/customers/new']);
  });

  it('toggles reminder completion and shows a status message', () => {
    const reminder = { id: 8, title: 'Submit report', isCompleted: false } as any;
    component.onReminderClick(reminder);
    const request = http.expectOne(`${rootUrl}/api/reminders/8/complete`);
    expect(request.request.method).toBe('PUT');
    request.flush(new Blob(['']));

    expect(reminder.isCompleted).toBeTrue();
    expect(snackBar.open).toHaveBeenCalledWith('Task completed: Submit report', 'Close', { duration: 2500 });
  });

  it('reopens completed reminders and handles update failures', () => {
    const reminder = { id: 8, title: 'Submit report', isCompleted: true } as any;
    component.onReminderClick(reminder);
    http.expectOne(`${rootUrl}/api/reminders/8/complete`).flush(new Blob(['']));
    expect(reminder.isCompleted).toBeFalse();
    expect(snackBar.open).toHaveBeenCalledWith('Task reopened: Submit report', 'Close', { duration: 2500 });

    component.onReminderClick(reminder);
    http.expectOne(`${rootUrl}/api/reminders/8/complete`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(snackBar.open).toHaveBeenCalledWith('Could not update Submit report. Please retry.', 'Close', { duration: 3000 });
  });

  it('ignores reminders without an ID', () => {
    component.onReminderClick({ title: 'Missing id' } as never);
    http.expectNone(request => request.url.includes('/api/reminders/'));
  });

  it('opens the loan dialog and reloads the dashboard after a successful creation', async () => {
    const afterClosed = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    afterClosed.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(afterClosed as never);

    await component.openNewLoanDialog();

    expect(dialog.open).toHaveBeenCalled();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush({});
  });

  it('handles null dashboard and reminder response bodies', () => {
    component.loadDashboardData();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(null);
    expect(component.isLoading).toBeFalse();
    expect(component.totalCustomers).toBe(0);
    expect(component.donutGradient).toBe('');

    component.loadReminders();
    http.expectOne(`${rootUrl}/api/reminders`).flush(null);
    expect(component.reminders).toEqual([]);
    expect(component.remindersError).toBeFalse();
    expect(component.isRemindersLoading).toBeFalse();
  });

  it('uses Collector as the fallback name for non-admin sessions without a name', () => {
    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue('Collector');
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(null);
    http.expectOne(`${rootUrl}/api/reminders`).flush(null);
    expect(component.userName).toBe('Collector');
  });

  it('does nothing when an unknown KPI type has no configured route', () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.onKpiClick('unknown' as any);
    expect(navigate).not.toHaveBeenCalled();
  });


  it('uses the afternoon greeting for local hours from noon through 4 PM', () => {
    spyOn(Date.prototype, 'getHours').and.returnValue(14);
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(null);
    http.expectOne(`${rootUrl}/api/reminders`).flush(null);
    expect(component.greeting).toBe('Good Afternoon');
  });

  it('uses the evening greeting for local hours from 5 PM onward', () => {
    spyOn(Date.prototype, 'getHours').and.returnValue(18);
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(null);
    http.expectOne(`${rootUrl}/api/reminders`).flush(null);
    expect(component.greeting).toBe('Good Evening');
  });

  it('uses Administrator when no session name is available for an Admin role', () => {
    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue('Admin');
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(null);
    http.expectOne(`${rootUrl}/api/reminders`).flush(null);
    expect(component.userName).toBe('Administrator');
  });


  it('returns false for a session that has no role list or primary role', () => {
    auth.currentUser.and.returnValue({ roles: null, role: null } as never);
    expect(component.canManageCollectionsAndReports).toBeFalse();
  });

});

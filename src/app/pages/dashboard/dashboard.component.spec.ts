import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from '../../core/services/auth.service';
import { CompanyConfigService, CompanySettingsDto } from '../../core/services/company-config.service';
import { EntityDrawerService } from '../../core/services/entity-drawer.service';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<DashboardComponent>>;
  let component: DashboardComponent;
  let http: HttpTestingController;
  let router: Router;
  let auth: jasmine.SpyObj<AuthService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let settingsSignal: ReturnType<typeof signal<CompanySettingsDto | null>>;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['getRole', 'currentUser', 'hasAnyRole']);
    auth.getRole.and.returnValue('Agent');
    auth.currentUser.and.returnValue({ fullName: 'Asha', role: 'Agent', roles: ['Agent'] } as never);
    auth.hasAnyRole.and.returnValue(false);
    settingsSignal = signal<CompanySettingsDto | null>({ companyName: 'Sri Finance' } as CompanySettingsDto);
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
        { provide: CompanyConfigService, useValue: { settings: settingsSignal } },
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
    trendBars: [{ label: 'Mon', collection: 40, target: 100 }],
    recentActivities: [{ date: '2026-12-29', customerId: '1', activity: 'Payment', amount: '₹500', status: 'Success' }]
  }, reminders: unknown[] = [{ id: 5, title: 'Call customer', isCompleted: false }]): void {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(summary);
    http.expectOne(`${rootUrl}/api/reminders`).flush(reminders);
  }

  it('initializes the greeting, user identity, company subtitle and live dashboard metrics', () => {
    initialize();
    expect(component.greeting).toMatch(/^Good (Morning|Afternoon|Evening)$/);
    expect(component.userName).toBe('Asha');
    expect(component.companySubtitle).toBe("Today's overview for Sri Finance.");
    expect(component.todayFormatted.length).toBeGreaterThan(0);
    expect(component.totalCustomers).toBe(120);
    expect(component.totalActiveLoans).toBe(85);
    expect(component.todaysTarget).toBe(50000);
    expect(component.collectedAmount).toBe(21000);
    expect(component.collectionTargetPct).toBe(42);
    expect(component.totalPortfolioValue).toBe(800000);
    expect(component.activeLoanPct).toBe(60);
    expect(component.overdueLoanPct).toBe(30);
    expect(component.npaLoanPct).toBe(10);
    expect(component.donutGradient).toContain('var(--color-success)');
    expect(component.donutGradient).toContain('var(--color-warning)');
    expect(component.donutGradient).toContain('var(--color-danger)');
    expect(component.hasTrendData).toBeTrue();
    expect(component.chartBars).toHaveSize(1);
    expect(component.recentActivities).toHaveSize(1);
    expect(component.reminders).toHaveSize(1);
    expect(component.isLoading).toBeFalse();
    expect(component.isRemindersLoading).toBeFalse();
    expect(component.hasDashboardError).toBeFalse();
  });

  it('uses role-based fallback names and calculates empty donut and trend state', () => {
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
      npaLoanPct: 0,
      trendBars: [{ label: 'Mon', collection: 0, target: 0 }]
    }, []);

    expect(component.userName).toBe('Administrator');
    expect(component.collectionTargetPct).toBe(0);
    expect(component.hasTrendData).toBeFalse();
    expect(component.donutGradient).toBe('conic-gradient(var(--color-border) 0% 100%)');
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

  it('delegates collection and report access to AuthService.hasAnyRole with shared roles', () => {
    auth.hasAnyRole.and.returnValue(false);
    expect(component.canManageCollectionsAndReports).toBeFalse();

    auth.hasAnyRole.and.returnValue(true);
    expect(component.canManageCollectionsAndReports).toBeTrue();
    expect(auth.hasAnyRole).toHaveBeenCalledWith(['SuperAdmin', 'Owner', 'Manager', 'Accountant', 'Admin']);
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

  it('formats fallback names using formatRoleLabel', () => {
    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue('Agent');
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/reports/dashboard-summary`).flush(null);
    http.expectOne(`${rootUrl}/api/reminders`).flush(null);
    expect(component.userName).toBe('Field Agent');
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

  it('builds a composite track key for recent activities and bar tooltips', () => {
    const key = component.trackActivity({ date: '2026-12-29', customerId: '7', activity: 'Payment', amount: '₹100' }, 2);
    expect(key).toBe('2026-12-29|7|Payment|₹100|2');
    expect(component.barTooltip({ label: 'Mon', collection: 65, target: 100 }, 'collection')).toBe('Mon — Collected: 65%');
  });

  it('falls back to a generic subtitle when company name is unavailable', () => {
    settingsSignal.set(null);
    expect(component.companySubtitle).toBe("Today's portfolio and collection overview.");
  });

  it('opens the customer drawer for valid activity clicks and respects modifier/invalid clicks', () => {
    const entityDrawer = TestBed.inject(EntityDrawerService);
    const openSpy = spyOn(entityDrawer, 'openCustomer');
    const normalEvent = { preventDefault: jasmine.createSpy('preventDefault'), metaKey: false, ctrlKey: false, shiftKey: false, button: 0 } as unknown as MouseEvent;
    const ctrlEvent = { preventDefault: jasmine.createSpy('preventDefault'), metaKey: false, ctrlKey: true, shiftKey: false, button: 0 } as unknown as MouseEvent;

    component.openCustomerDrawer('15', normalEvent);
    expect(normalEvent.preventDefault).toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledWith(15);

    openSpy.calls.reset();
    component.openCustomerDrawer('15', ctrlEvent);
    expect(ctrlEvent.preventDefault).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();

    component.openCustomerDrawer(undefined, normalEvent);
    component.openCustomerDrawer('0', normalEvent);
    component.openCustomerDrawer('abc', normalEvent);
    expect(openSpy).not.toHaveBeenCalled();
  });
});

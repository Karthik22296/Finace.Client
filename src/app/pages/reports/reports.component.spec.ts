import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MatTabChangeEvent } from '@angular/material/tabs';
import {
  CollectorReportRow,
  LoanSummaryReportRow,
  PendingReportRow,
  ReportsComponent
} from './reports.component';
import { ApiConfiguration } from '../../../api/api-configuration';
import { ToastService } from '../../core/services/toast.service';
import { EntityDrawerService } from '../../core/services/entity-drawer.service';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for asynchronous component state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

function makeTabEvent(textLabel: string): MatTabChangeEvent {
  return {
    index: 0,
    tab: { textLabel } as MatTabChangeEvent['tab']
  };
}

describe('ReportsComponent', () => {
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let entityDrawer: jasmine.SpyObj<EntityDrawerService>;
  let fixture: ReturnType<typeof TestBed.createComponent<ReportsComponent>>;
  let component: ReportsComponent;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    entityDrawer = jasmine.createSpyObj<EntityDrawerService>('EntityDrawerService', ['openLoan', 'openCustomer']);
    TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: ToastService, useValue: toast },
        { provide: EntityDrawerService, useValue: entityDrawer }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReportsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob([JSON.stringify([
      { branchId: 1, branchName: 'Main', isActive: true },
      { branchId: 2, branchName: 'Closed', isActive: false },
      { branchName: 'Missing ID', isActive: true }
    ])]));
  });

  afterEach(() => http.verify());

  it('loads only active branches with identifiers', async () => {
    await waitFor(() => component.branches.length > 0);
    expect(component.branches).toEqual([{ id: 1, name: 'Main' }]);
  });

  it('reports branch-filter loading failures', () => {
    const second = TestBed.createComponent(ReportsComponent);
    second.detectChanges();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });
    expect(toast.error).toHaveBeenCalledWith('Unable to load branch filters.');
  });

  it('validates customer ID and date range before requesting a ledger', () => {
    component.downloadCustomerLedger();
    expect(toast.error).toHaveBeenCalledWith('Enter a valid Customer ID.');
    http.expectNone(request => request.url.includes('/api/reports/customer-ledger'));

    component.ledgerForm.customerId = 15;
    component.ledgerForm.fromDate = new Date(2026, 5, 20);
    component.ledgerForm.toDate = new Date(2026, 5, 10);
    component.downloadCustomerLedger();
    expect(toast.error).toHaveBeenCalledWith('Start date cannot be after the end date.');
    http.expectNone(request => request.url.includes('/api/reports/customer-ledger'));
  });

  it('downloads a customer ledger with local date parameters', () => {
    const createUrl = spyOn(window.URL, 'createObjectURL').and.returnValue('blob:ledger');
    const revokeUrl = spyOn(window.URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click');
    component.ledgerForm = {
      customerId: 15,
      fromDate: new Date(2026, 5, 1),
      toDate: new Date(2026, 5, 30)
    };

    component.downloadCustomerLedger();

    const request = http.expectOne(req => req.url.includes('/api/reports/customer-ledger/15'));
    expect(request.request.method).toBe('GET');
    expect(request.request.urlWithParams).toContain('fromDate=2026-06-01');
    expect(request.request.urlWithParams).toContain('toDate=2026-06-30');
    request.flush(new Blob(['pdf'], { type: 'application/pdf' }));

    expect(createUrl).toHaveBeenCalled();
    expect(revokeUrl).toHaveBeenCalledWith('blob:ledger');
    expect(component.isLedgerLoading).toBeFalse();
  });

  it('handles ledger report request errors', () => {
    component.ledgerForm.customerId = 15;
    component.downloadCustomerLedger();
    http.expectOne(req => req.url.includes('/api/reports/customer-ledger/15'))
      .flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });

    expect(toast.error).toHaveBeenCalledWith('Error generating customer ledger report.');
    expect(component.isLedgerLoading).toBeFalse();
  });

  it('downloads a high-risk report for the selected branch', () => {
    spyOn(window.URL, 'createObjectURL').and.returnValue('blob:risk');
    spyOn(window.URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click');
    component.highRiskForm.branchId = 9;

    component.downloadHighRisk();

    const request = http.expectOne(req => req.url.includes('/api/reports/high-risk'));
    expect(request.request.urlWithParams).toContain('branchId=9');
    request.flush(new Blob(['pdf']));
    expect(component.isHighRiskLoading).toBeFalse();
  });

  it('handles high-risk report failures', () => {
    component.downloadHighRisk();
    http.expectOne(req => req.url.includes('/api/reports/high-risk'))
      .flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });
    expect(toast.error).toHaveBeenCalledWith('Error generating high-risk report.');
    expect(component.isHighRiskLoading).toBeFalse();
  });

  it('validates the daily collection date before requesting a report', () => {
    component.dailyCollectionForm.date = null as unknown as Date;
    component.downloadDailyCollection();
    expect(toast.error).toHaveBeenCalledWith('Please select a date.');
    http.expectNone(request => request.url.includes('/api/reports/daily-collection'));
  });

  it('downloads daily collection report with date and branch parameters', () => {
    spyOn(window.URL, 'createObjectURL').and.returnValue('blob:daily');
    spyOn(window.URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click');
    component.dailyCollectionForm = { date: new Date(2026, 11, 28), branchId: 4 };

    component.downloadDailyCollection();

    const request = http.expectOne(req => req.url.includes('/api/reports/daily-collection'));
    expect(request.request.urlWithParams).toContain('date=2026-12-28');
    expect(request.request.urlWithParams).toContain('branchId=4');
    request.flush(new Blob(['pdf']));
    expect(component.isDailyCollectionLoading).toBeFalse();
  });

  it('handles daily collection report failures', () => {
    component.downloadDailyCollection();
    http.expectOne(req => req.url.includes('/api/reports/daily-collection'))
      .flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });
    expect(toast.error).toHaveBeenCalledWith('Error generating daily collection report.');
    expect(component.isDailyCollectionLoading).toBeFalse();
  });

  it('handles null file bodies from each report endpoint', () => {
    component.ledgerForm.customerId = 20;
    component.downloadCustomerLedger();
    http.expectOne(req => req.url.includes('/api/reports/customer-ledger/20')).flush(null);
    expect(toast.error).toHaveBeenCalledWith('The report returned no file.');
    expect(component.isLedgerLoading).toBeFalse();

    component.downloadHighRisk();
    http.expectOne(req => req.url.includes('/api/reports/high-risk')).flush(null);
    expect(toast.error).toHaveBeenCalledWith('The report returned no file.');
    expect(component.isHighRiskLoading).toBeFalse();

    component.downloadDailyCollection();
    http.expectOne(req => req.url.includes('/api/reports/daily-collection')).flush(null);
    expect(toast.error).toHaveBeenCalledWith('The report returned no file.');
    expect(component.isDailyCollectionLoading).toBeFalse();
  });

  describe('Pending Collections tab', () => {
    const samplePending: PendingReportRow[] = [
      {
        loanId: 101,
        loanNumber: 'LN-101',
        customerCode: '11',
        customerName: 'Asha Devi',
        mobileNumber: '9876543210',
        loanAmount: 10000,
        totalCollected: 4000,
        balanceAmount: 6000,
        daysElapsed: 42,
        status: 'Yellow'
      },
      {
        loanId: 102,
        loanNumber: 'LN-102',
        customerCode: '12',
        customerName: 'Vikram Rao',
        mobileNumber: '9123456789',
        loanAmount: 5000,
        totalCollected: 1000,
        balanceAmount: 4000,
        daysElapsed: 120,
        status: 'Red'
      }
    ];

    it('lazy-loads pending collections on first tab selection and computes totals', async () => {
      component.pendingBranchId.set(1);
      component.pendingStatus.set('Yellow');
      component.onTabChange(makeTabEvent('Pending Collections'));

      const req = http.expectOne(r => r.url.includes('/api/reports/pending'));
      expect(req.request.urlWithParams).toContain('branchId=1');
      expect(req.request.urlWithParams).toContain('status=Yellow');
      req.flush(new Blob([JSON.stringify(samplePending)]));

      await waitFor(() => !component.isPendingLoading());
      expect(component.pendingSummary()).toEqual({
        count: 2,
        totalLoanAmount: 15000,
        totalCollected: 5000,
        totalBalance: 10000
      });
      expect(component.pendingViewRows()[0].statusLabel).toBe('Overdue');
      expect(component.pendingViewRows()[1].statusLabel).toBe('NPA');

      // Re-selecting the same tab does not re-fetch automatically
      component.onTabChange(makeTabEvent('Pending Collections'));
      http.expectNone(r => r.url.includes('/api/reports/pending'));
    });

    it('handles pending collections API error state', async () => {
      component.loadPendingReport();
      http.expectOne(r => r.url.includes('/api/reports/pending'))
        .flush(new Blob(['boom']), { status: 500, statusText: 'Server Error' });

      await waitFor(() => !component.isPendingLoading());
      expect(component.pendingRows()).toEqual([]);
      expect(component.pendingError()).toBe('Unable to load pending collections report.');
      expect(toast.error).toHaveBeenCalledWith('Unable to load pending collections report.');
    });

    it('opens entity drawer links on normal click and ignores modified clicks', () => {
      const normalEvent = new MouseEvent('click', { cancelable: true });
      component.openLoanDrawer(101, normalEvent);
      expect(normalEvent.defaultPrevented).toBeTrue();
      expect(entityDrawer.openLoan).toHaveBeenCalledWith(101);

      const ctrlEvent = new MouseEvent('click', { ctrlKey: true, cancelable: true });
      component.openCustomerDrawer('11', ctrlEvent);
      expect(ctrlEvent.defaultPrevented).toBeFalse();
      expect(entityDrawer.openCustomer).not.toHaveBeenCalled();

      const customerClick = new MouseEvent('click', { cancelable: true });
      component.openCustomerDrawer('11', customerClick);
      expect(customerClick.defaultPrevented).toBeTrue();
      expect(entityDrawer.openCustomer).toHaveBeenCalledWith(11);
    });
  });

  describe('Loan Summary tab', () => {
    const sampleSummary: LoanSummaryReportRow[] = [
      {
        loanId: 201,
        loanNumber: 'LN-201',
        customerCode: '21',
        customerName: 'Meera Nair',
        branchName: 'Main',
        loanAmount: 20000,
        dailyDueAmount: 200,
        totalCollected: 12000,
        balanceAmount: 8000,
        daysElapsed: 60,
        status: 'Green',
        isClosed: false,
        startDate: '2026-10-01T00:00:00Z',
        expectedEndDate: '2027-01-09T00:00:00Z'
      },
      {
        loanId: 202,
        loanNumber: 'LN-202',
        customerCode: '22',
        customerName: 'Suresh Iyer',
        branchName: 'Main',
        loanAmount: 10000,
        dailyDueAmount: 100,
        totalCollected: 10000,
        balanceAmount: 0,
        daysElapsed: 100,
        status: 'Green',
        isClosed: true,
        startDate: '2026-07-01T00:00:00Z',
        expectedEndDate: '2026-10-09T00:00:00Z'
      }
    ];

    it('loads loan summary with branch, isClosed, and status filters', async () => {
      component.loanSummaryBranchId.set(1);
      component.loanSummaryClosedState.set('closed');
      component.loanSummaryStatus.set('Green');
      component.onTabChange(makeTabEvent('Loan Summary'));

      const req = http.expectOne(r => r.url.includes('/api/reports/loan-summary'));
      expect(req.request.urlWithParams).toContain('branchId=1');
      expect(req.request.urlWithParams).toContain('isClosed=true');
      expect(req.request.urlWithParams).toContain('status=Green');
      req.flush(new Blob([JSON.stringify(sampleSummary)]));

      await waitFor(() => !component.isLoanSummaryLoading());
      expect(component.loanSummaryTotals()).toEqual({
        count: 2,
        totalPrincipal: 30000,
        totalCollected: 22000,
        totalOutstanding: 8000
      });
      expect(component.loanSummaryViewRows()[0].statusLabel).toBe('Active');
      expect(component.loanSummaryViewRows()[1].statusLabel).toBe('Closed');
    });

    it('handles loan summary API errors', async () => {
      component.loadLoanSummaryReport();
      http.expectOne(r => r.url.includes('/api/reports/loan-summary'))
        .flush(new Blob(['err']), { status: 500, statusText: 'Server Error' });

      await waitFor(() => !component.isLoanSummaryLoading());
      expect(component.loanSummaryRows()).toEqual([]);
      expect(component.loanSummaryError()).toBe('Unable to load loan summary report.');
    });
  });

  describe('Collector & EOD Handover tab', () => {
    const sampleCollectors: CollectorReportRow[] = [
      {
        collectorId: 'col-1',
        collectorName: 'Arjun Patel',
        collectionCount: 12,
        totalCollected: 6500,
        approvedCount: 10,
        pendingCount: 2
      },
      {
        collectorId: 'col-2',
        collectorName: 'Priya Menon',
        collectionCount: 8,
        totalCollected: 3500,
        approvedCount: 8,
        pendingCount: 0
      }
    ];

    it('validates collector date range before calling the API', () => {
      component.collectorFromDate.set(new Date(2026, 11, 30));
      component.collectorToDate.set(new Date(2026, 11, 20));
      component.loadCollectorReport();

      expect(toast.error).toHaveBeenCalledWith('Start date cannot be after the end date.');
      http.expectNone(r => r.url.includes('/api/reports/collector'));
    });

    it('loads collector rows, defaults expected cash to total, and seeds selected collector for reconciliation', async () => {
      component.collectorFromDate.set(new Date(2026, 11, 25));
      component.collectorToDate.set(new Date(2026, 11, 30));
      component.collectorBranchId.set(1);

      component.onTabChange(makeTabEvent('Collector & EOD Handover'));

      const req = http.expectOne(r => r.url.includes('/api/reports/collector'));
      expect(req.request.urlWithParams).toContain('fromDate=2026-12-25');
      expect(req.request.urlWithParams).toContain('toDate=2026-12-30');
      expect(req.request.urlWithParams).toContain('branchId=1');
      req.flush(new Blob([JSON.stringify(sampleCollectors)]));

      await waitFor(() => !component.isCollectorLoading());
      expect(component.collectorTotals()).toEqual({
        collectorCount: 2,
        collectionCount: 20,
        approvedCount: 18,
        pendingCount: 2,
        totalCollected: 10000
      });
      expect(component.handoverExpectedCash()).toBe(10000);
      expect(component.handoverCollectorName()).toBe('');

      component.reconcileCollector(sampleCollectors[1]);
      expect(component.handoverExpectedCash()).toBe(3500);
      expect(component.handoverCollectorName()).toBe('Priya Menon');

      component.clearSelectedCollector();
      expect(component.handoverExpectedCash()).toBe(10000);
      expect(component.handoverCollectorName()).toBe('');
    });

    it('handles collector API error and resets selected collector', async () => {
      component.selectedCollectorId.set('col-1');
      component.loadCollectorReport();
      http.expectOne(r => r.url.includes('/api/reports/collector'))
        .flush(new Blob(['fail']), { status: 500, statusText: 'Server Error' });

      await waitFor(() => !component.isCollectorLoading());
      expect(component.collectorRows()).toEqual([]);
      expect(component.selectedCollectorId()).toBeNull();
      expect(component.collectorError()).toBe('Unable to load collector report.');
    });
  });
});

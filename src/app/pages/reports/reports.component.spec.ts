import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { ReportsComponent } from './reports.component';
import { ApiConfiguration } from '../../../api/api-configuration';
import { ToastService } from '../../core/services/toast.service';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for asynchronous component state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('ReportsComponent', () => {
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let fixture: ReturnType<typeof TestBed.createComponent<ReportsComponent>>;
  let component: ReportsComponent;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: ToastService, useValue: toast }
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
    // A second component instance allows the initial branch request to fail.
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

  it('uses the dashboard fallback route when browser history is empty', () => {
    spyOnProperty(window.history, 'length', 'get').and.returnValue(1);
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));

    component.goBack();

    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

});

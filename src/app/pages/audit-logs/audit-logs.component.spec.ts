import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuditLogEntry, AuditLogsComponent } from './audit-logs.component';

function jsonBlob(value: unknown): Blob {
  return new Blob([JSON.stringify(value)], { type: 'application/json' });
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 60));
}

describe('AuditLogsComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<AuditLogsComponent>>;
  let component: AuditLogsComponent;
  let http: HttpTestingController;
  const rootUrl = 'https://api.example.test';

  const sampleLogs: AuditLogEntry[] = [
    {
      auditLogId: 101,
      moduleName: 'Collection',
      actionType: 'Update',
      recordId: '42',
      oldValue: '{"amount":500,"status":"Pending"}',
      newValue: '{"amount":750,"status":"Verified"}',
      changedBy: 'manager@example.test',
      changedAt: '2026-12-30T05:10:00Z',
      reason: 'Corrected cash receipt'
    },
    {
      auditLogId: 102,
      moduleName: 'Loan',
      actionType: 'Approve',
      recordId: '99',
      oldValue: null,
      newValue: 'plain text approval note',
      changedBy: 'owner@example.test',
      changedAt: '2026-12-30T05:00:00Z',
      reason: null
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AuditLogsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNativeDateAdapter(),
        { provide: ApiConfiguration, useValue: { rootUrl } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AuditLogsComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads audit logs on init and parses blob JSON response', async () => {
    component.ngOnInit();
    expect(component.isLoading()).toBeTrue();

    const req = http.expectOne(r =>
      r.url === `${rootUrl}/api/audit-logs` &&
      r.params.get('page') === '1' &&
      r.params.get('pageSize') === '50'
    );
    expect(req.request.method).toBe('GET');
    req.flush(jsonBlob(sampleLogs));

    await flushMicrotasks();

    expect(component.isLoading()).toBeFalse();
    expect(component.hasError()).toBeFalse();
    expect(component.logs()).toEqual(sampleLogs);
    expect(component.rangeLabel()).toBe('1–2');
    expect(component.hasPrevPage()).toBeFalse();
    expect(component.hasNextPage()).toBeFalse();
  });

  it('applies filters and resets back to defaults', async () => {
    component.ngOnInit();
    http.expectOne(r => r.url === `${rootUrl}/api/audit-logs`).flush(jsonBlob([]));
    await flushMicrotasks();

    component.filterForm.setValue({
      moduleName: 'Collection',
      actionType: 'Reject',
      changedBy: 'admin@example.test',
      fromDate: '2026-12-01',
      toDate: '2026-12-30'
    });
    component.applyFilters();

    const filteredReq = http.expectOne(r =>
      r.url === `${rootUrl}/api/audit-logs` &&
      r.params.get('moduleName') === 'Collection' &&
      r.params.get('actionType') === 'Reject' &&
      r.params.get('changedBy') === 'admin@example.test' &&
      r.params.get('fromDate') === '2026-12-01' &&
      r.params.get('toDate') === '2026-12-30' &&
      r.params.get('page') === '1'
    );
    filteredReq.flush(jsonBlob([sampleLogs[0]]));
    await flushMicrotasks();

    expect(component.hasActiveFilters()).toBeTrue();
    expect(component.logs().length).toBe(1);

    component.resetFilters();
    const resetReq = http.expectOne(r =>
      r.url === `${rootUrl}/api/audit-logs` &&
      !r.params.has('moduleName') &&
      !r.params.has('actionType') &&
      !r.params.has('changedBy') &&
      !r.params.has('fromDate') &&
      !r.params.has('toDate') &&
      r.params.get('page') === '1'
    );
    resetReq.flush(jsonBlob(sampleLogs));
    await flushMicrotasks();

    expect(component.hasActiveFilters()).toBeFalse();
  });

  it('paginates forward and backward when a full page is returned', async () => {
    const fullPage: AuditLogEntry[] = Array.from({ length: 50 }, (_, i) => ({
      ...sampleLogs[0],
      auditLogId: i + 1
    }));

    component.ngOnInit();
    http.expectOne(r => r.params.get('page') === '1').flush(jsonBlob(fullPage));
    await flushMicrotasks();

    expect(component.hasNextPage()).toBeTrue();
    expect(component.rangeLabel()).toBe('1–50');

    component.nextPage();
    http.expectOne(r => r.params.get('page') === '2').flush(jsonBlob([sampleLogs[1]]));
    await flushMicrotasks();

    expect(component.page()).toBe(2);
    expect(component.hasPrevPage()).toBeTrue();
    expect(component.hasNextPage()).toBeFalse();
    expect(component.rangeLabel()).toBe('51–51');

    component.previousPage();
    http.expectOne(r => r.params.get('page') === '1').flush(jsonBlob(fullPage));
    await flushMicrotasks();

    expect(component.page()).toBe(1);
  });

  it('maps action tones and formats JSON and plain text diff values', () => {
    expect(component.getActionTone('Create')).toBe('success');
    expect(component.getActionTone('Approve')).toBe('success');
    expect(component.getActionTone('Update')).toBe('info');
    expect(component.getActionTone('Verify')).toBe('info');
    expect(component.getActionTone('Reject')).toBe('danger');
    expect(component.getActionTone('Reverse')).toBe('danger');
    expect(component.getActionTone('Delete')).toBe('danger');
    expect(component.getActionTone('Custom')).toBe('neutral');

    const jsonFormatted = component.formatValue('{"a":1,"b":"two"}');
    expect(jsonFormatted.isJson).toBeTrue();
    expect(jsonFormatted.isEmpty).toBeFalse();
    expect(jsonFormatted.text).toContain('\n  "a": 1');

    const plainFormatted = component.formatValue('plain value');
    expect(plainFormatted.isJson).toBeFalse();
    expect(plainFormatted.text).toBe('plain value');

    const emptyFormatted = component.formatValue(null);
    expect(emptyFormatted.isEmpty).toBeTrue();

    expect(component.getChangedKeysCount(sampleLogs[0])).toBe(2);
    expect(component.getChangedKeysCount(sampleLogs[1])).toBeNull();
  });

  it('toggles expanded row detail panel', () => {
    expect(component.expandedLogId()).toBeNull();
    component.toggleExpand(101);
    expect(component.expandedLogId()).toBe(101);
    component.toggleExpand(102);
    expect(component.expandedLogId()).toBe(102);
    component.toggleExpand(102);
    expect(component.expandedLogId()).toBeNull();
  });

  it('sets error state on HTTP failure and malformed JSON body', async () => {
    component.ngOnInit();
    http.expectOne(r => r.url === `${rootUrl}/api/audit-logs`).flush(
      new Blob([''], { type: 'text/plain' }),
      { status: 403, statusText: 'Forbidden' }
    );
    expect(component.isLoading()).toBeFalse();
    expect(component.hasError()).toBeTrue();
    expect(component.errorMessage()).toBe('You do not have permission to view audit logs.');

    component.refresh();
    http.expectOne(r => r.url === `${rootUrl}/api/audit-logs`).flush(
      new Blob(['not valid json'], { type: 'application/json' })
    );
    await flushMicrotasks();

    expect(component.hasError()).toBeTrue();
    expect(component.errorMessage()).toBe('Received an invalid audit log response from the server.');
  });

  it('serializes Date objects as local YYYY-MM-DD strings without UTC shifting and handles autocomplete selection', async () => {
    component.ngOnInit();
    http.expectOne(r => r.url === `${rootUrl}/api/audit-logs`).flush(jsonBlob([]));
    await flushMicrotasks();

    component.filterForm.patchValue({
      fromDate: new Date(2026, 0, 5),
      toDate: new Date(2026, 11, 31)
    });
    component.onActionSelected({ option: { value: 'Verify' } } as MatAutocompleteSelectedEvent);

    const req = http.expectOne(r =>
      r.url === `${rootUrl}/api/audit-logs` &&
      r.params.get('actionType') === 'Verify' &&
      r.params.get('fromDate') === '2026-01-05' &&
      r.params.get('toDate') === '2026-12-31' &&
      r.params.get('page') === '1'
    );
    req.flush(jsonBlob([]));
    await flushMicrotasks();

    expect(component.filterForm.controls.actionType.value).toBe('Verify');
    expect(component.hasActiveFilters()).toBeTrue();
  });
});

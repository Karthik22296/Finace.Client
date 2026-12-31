import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { AuthService } from '../../../core/services/auth.service';
import { CashHandoverResponse, CashHandoversService } from '../../../core/services/cash-handovers.service';
import { ToastService } from '../../../core/services/toast.service';
import { CashHandoversComponent } from './cash-handovers.component';

function jsonBlob(payload: unknown): Blob {
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

describe('CashHandoversComponent', () => {
  const rootUrl = 'https://api.example.test';
  let handoversService: jasmine.SpyObj<CashHandoversService>;
  let authService: jasmine.SpyObj<AuthService>;
  let toast: jasmine.SpyObj<ToastService>;
  let http: HttpTestingController;
  let component: CashHandoversComponent;

  const sampleHandover: CashHandoverResponse = {
    cashHandoverId: 11,
    branchId: 1,
    branchName: 'Madurai Main',
    collectorId: 'u-1',
    collectorName: 'Arun Kumar',
    businessDate: '2026-12-31',
    expectedCash: 5000,
    expectedUpi: 1000,
    actualCashHandedOver: 4900,
    varianceAmount: -100,
    status: 'Submitted',
    remarks: 'Short by 100',
    submittedAtUtc: '2026-12-31T10:00:00Z',
    verifiedBy: null,
    verifiedAtUtc: null
  };

  beforeEach(async () => {
    handoversService = jasmine.createSpyObj<CashHandoversService>('CashHandoversService', ['getAll', 'submit', 'verify']);
    authService = jasmine.createSpyObj<AuthService>('AuthService', ['hasAnyRole']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);

    authService.hasAnyRole.and.returnValue(true);
    handoversService.getAll.and.returnValue(of([sampleHandover]));

    await TestBed.configureTestingModule({
      imports: [CashHandoversComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: CashHandoversService, useValue: handoversService },
        { provide: AuthService, useValue: authService },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CashHandoversComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  it('loads handovers and branches on init and computes summary counts', async () => {
    handoversService.getAll.and.returnValue(of([
      sampleHandover,
      { ...sampleHandover, cashHandoverId: 12, status: 'Verified' },
      { ...sampleHandover, cashHandoverId: 13, status: 'Discrepancy' }
    ]));

    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/branches`).flush(jsonBlob([{ branchId: 1, branchName: 'Madurai Main', isActive: true }]));
    await new Promise(resolve => setTimeout(resolve, 60));

    expect(component.pendingCount()).toBe(1);
    expect(component.verifiedCount()).toBe(1);
    expect(component.discrepancyCount()).toBe(1);
    expect(component.getStatusPillClass('Submitted')).toBe('status-pill status-pill--warning');
    expect(component.getStatusPillClass('Verified')).toBe('status-pill status-pill--green');
    expect(component.getStatusPillClass('Discrepancy')).toBe('status-pill status-pill--red');
    expect(component.formatCurrency(5000)).toContain('5,000');
  });

  it('handles load errors and date filter changes', () => {
    handoversService.getAll.and.returnValue(throwError(() => new Error('down')));
    component.loadHandovers();
    expect(component.loadError()).toBe('Unable to load cash handovers.');

    handoversService.getAll.and.returnValue(of([]));
    component.onDateFilterChange({ target: { value: '2026-12-30' } } as unknown as Event);
    expect(component.dateFilter()).toBe('2026-12-30');
    expect(handoversService.getAll).toHaveBeenCalledWith({ date: '2026-12-30' });

    component.clearDateFilter();
    expect(component.dateFilter()).toBe('');
    component.clearDateFilter();
  });

  it('validates branch, submits handover, and surfaces 409 conflict clearly', () => {
    component.submitForm.setValue({
      businessDate: '2026-12-31',
      actualCashHandedOver: 5000,
      branchId: null,
      remarks: ''
    });
    component.submitHandover();
    expect(component.submitError()).toBe('Please select a branch before submitting the handover.');

    component.submitForm.patchValue({ actualCashHandedOver: -10 });
    component.submitHandover();
    expect(handoversService.submit).not.toHaveBeenCalled();

    component.submitForm.setValue({
      businessDate: '2026-12-31',
      actualCashHandedOver: 5000,
      branchId: 1,
      remarks: ' Evening cash '
    });
    handoversService.submit.and.returnValue(of(sampleHandover));
    component.submitHandover();
    expect(component.handovers()).toEqual([sampleHandover]);
    expect(toast.success).toHaveBeenCalledWith('Cash handover submitted for 2026-12-31.');

    component.submitForm.setValue({
      businessDate: '2026-12-31',
      actualCashHandedOver: 5000,
      branchId: 1,
      remarks: ''
    });
    handoversService.submit.and.returnValue(
      throwError(() => new HttpErrorResponse({
        status: 409,
        statusText: 'Conflict',
        error: { message: 'A cash handover has already been submitted for this date.' }
      }))
    );
    component.submitHandover();
    expect(component.submitConflict()).toBeTrue();
    expect(component.submitError()).toBe('A cash handover has already been submitted for this date.');
    expect(toast.error).toHaveBeenCalledWith('A cash handover has already been submitted for this date.');
  });

  it('verifies or flags discrepancy on a handover and handles errors', () => {
    component.handovers.set([sampleHandover]);
    component.openVerifyControls(11);
    expect(component.selectedVerifyId()).toBe(11);

    component.verifyRemarksControl.setValue('Counted and approved');
    handoversService.verify.and.returnValue(of({ ...sampleHandover, status: 'Verified' }));
    component.verifyHandover(sampleHandover, 'Verified');

    expect(component.selectedVerifyId()).toBeNull();
    expect(component.handovers()[0].status).toBe('Verified');
    expect(toast.success).toHaveBeenCalledWith('Handover #11 marked as Verified.');

    component.openVerifyControls(11);
    component.cancelVerify();
    expect(component.selectedVerifyId()).toBeNull();

    handoversService.verify.and.returnValue(throwError(() => new Error('err')));
    component.verifyHandover(sampleHandover, 'Discrepancy');
    expect(toast.error).toHaveBeenCalledWith('Failed to update handover verification status.');
  });

  it('only prepends newly submitted handover when it matches active date filter', () => {
    component.handovers.set([]);
    component.dateFilter.set('2026-12-30');
    component.submitForm.setValue({
      businessDate: '2026-12-31',
      actualCashHandedOver: 5000,
      branchId: 1,
      remarks: ''
    });
    handoversService.submit.and.returnValue(of(sampleHandover));
    component.submitHandover();
    expect(component.handovers()).toEqual([]);

    component.dateFilter.set('2026-12-31');
    component.submitHandover();
    expect(component.handovers()).toEqual([sampleHandover]);
  });

  it('cancels previous in-flight loadHandovers request when called again', () => {
    const first$ = new Subject<CashHandoverResponse[]>();
    const second$ = new Subject<CashHandoverResponse[]>();
    handoversService.getAll.and.returnValues(first$.asObservable(), second$.asObservable());

    component.loadHandovers();
    component.loadHandovers();

    first$.next([{ ...sampleHandover, cashHandoverId: 99 }]);
    first$.complete();
    expect(component.handovers()).toEqual([]);

    second$.next([sampleHandover]);
    second$.complete();
    expect(component.handovers()).toEqual([sampleHandover]);
  });
});
